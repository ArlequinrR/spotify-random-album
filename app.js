const $ = id => document.getElementById(id)
const redirect_uri = location.origin + '/callback'
const store = localStorage
const timeoutMs = 12000
let session = JSON.parse(store.session || 'null')

function render() {
  $('label').textContent = session ? 'Pick an album' : 'Connect to Spotify'
  $('settings').hidden = !store.client
  $('settings').textContent = session ? 'Disconnect' : 'Change Client ID'
  $('pick').disabled = $('settings').disabled = false
}

function disconnect() {
  session = null
  delete store.session
  $('cover').hidden = true
  $('cover').removeAttribute('src')
  $('art').removeAttribute('href')
  $('sleeve').style.display = ''
  $('name').textContent = ''
  $('artist').textContent = 'Pick a random album from your Spotify library.'
  $('message').textContent = ''
  render()
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
}

async function authorize() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)))
  const state = crypto.randomUUID()
  sessionStorage.pending = JSON.stringify({verifier,state})
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  location.assign('https://accounts.spotify.com/authorize?' + new URLSearchParams({
    client_id:store.client, response_type:'code', redirect_uri, state,
    scope:'user-library-read', code_challenge_method:'S256', code_challenge:base64url(digest)
  }))
}

async function token(params) {
  const response = await fetch('https://accounts.spotify.com/api/token', {
    signal:AbortSignal.timeout(timeoutMs),
    method:'POST', body:new URLSearchParams({client_id:store.client,...params})
  })
  if (!response.ok) {
    if (response.status === 400 || response.status === 401) disconnect()
    throw Error('Spotify couldn’t verify your session. Check your Client ID and try again.')
  }
  const data = await response.json()
  session = {access:data.access_token,refresh:data.refresh_token || session?.refresh,
    ...(params.grant_type === 'refresh_token' && {total:session.total, last:session.last}),
    expires:Date.now() + data.expires_in * 1000 - 30000}
  store.session = JSON.stringify(session)
}

async function callback() {
  const query = new URLSearchParams(location.search)
  history.replaceState(null,'','/')
  const pending = JSON.parse(sessionStorage.pending || 'null')
  delete sessionStorage.pending
  if (!pending || pending.state !== query.get('state') || !query.has('code'))
    throw Error('Connection incomplete. Please try again.')
  await token({grant_type:'authorization_code',code:query.get('code'),
    redirect_uri,code_verifier:pending.verifier})
  await draw()
}

async function albums(offset, retry = true) {
  if (Date.now() >= session.expires) {
    await token({grant_type:'refresh_token',refresh_token:session.refresh})
    retry = false
  }
  const response = await fetch('https://api.spotify.com/v1/me/albums?limit=1&offset=' + offset,
    {headers:{Authorization:'Bearer ' + session.access},cache:'no-store',signal:AbortSignal.timeout(timeoutMs)})
  if (response.status === 401 && retry) {
    session.expires = 0
    return albums(offset,false)
  }
  if (response.status === 401) {
    disconnect()
    throw Error('Your session expired. Please reconnect to Spotify.')
  }
  if (response.status === 403) throw Error('Spotify denied access. Check your Premium subscription and app permissions.')
  if (response.status === 429) throw Error('Too many requests to Spotify. Try again later.')
  if (!response.ok) throw Error('Couldn’t load your library. Please try again.')
  return response.json()
}

function pickIndex(count, skip) {
  if (count < 2) return 0
  if (skip == null || skip >= count) return Math.floor(Math.random() * count)
  const index = Math.floor(Math.random() * (count - 1))
  return index >= skip ? index + 1 : index
}

async function draw() {
  // Skip the previous position without retrying random numbers.
  const count = session.total || 0
  let index = pickIndex(count, session.last?.index)
  let page = await albums(index)
  if (page.total !== count && page.total > 0) {
    const updated = pickIndex(page.total)
    if (updated !== index) page = await albums(updated)
    index = updated
  }
  // Spotify may have moved the previous album when the library changed.
  if (page.total > 1 && session.last && page.items[0]?.album?.id === session.last.id) {
    index = pickIndex(page.total, index)
    page = await albums(index)
  }
  session.total = page.total
  if (!page.total) throw Error('No saved albums yet. Save an album on Spotify and try again.')
  const album = page.items[0]?.album
  if (!album || (page.total > 1 && album.id === session.last?.id))
    throw Error('Your library changed. Pick again.')
  session.last = {index, id:album.id}
  store.session = JSON.stringify(session)
  $('name').textContent = album.name
  $('artist').textContent = album.artists.map(a => a.name).join(', ')
  $('art').href = 'https://open.spotify.com/album/' + encodeURIComponent(album.id)
  $('art').setAttribute('aria-label','Open in Spotify')
  const image = album.images?.[0]?.url
  $('cover').hidden = !image
  $('sleeve').style.display = image ? 'none' : ''
  if (image) $('cover').src = image
}

async function run(action) {
  $('message').textContent = ''
  $('pick').disabled = $('settings').disabled = true
  $('label').textContent = 'Loading…'
  try { await action() }
  catch (error) {
    $('message').textContent = error.name === 'TimeoutError' ?
      'Spotify took too long to respond. Please try again.' : error instanceof TypeError ?
      'Couldn’t reach Spotify. Check your internet connection.' : error.message
  } finally { render() }
}

function configure() {
  $('client').value = store.client || ''
  $('setup').showModal()
}
$('cover').onerror = () => {
  $('cover').hidden = true
  $('sleeve').style.display = ''
  $('message').textContent = 'Couldn’t load the album cover.'
}
$('settings').onclick = () => session ? disconnect() : configure()
$('cancel').onclick = () => $('setup').close()
$('config').onsubmit = event => {
  event.preventDefault()
  store.client = $('client').value.trim()
  $('setup').close()
  run(authorize)
}
$('pick').onclick = () => session ? run(draw) : store.client ? run(authorize) : configure()
if (location.pathname === '/callback') run(callback)
else render()

// Keep the local callback server available while the app is open.
setInterval(() => fetch('/ping').catch(() => {}), 60000)
