import crypto from 'crypto'
import { readSecureJson, writeSecureJson, secureBlobReady } from './secureJson'

const TOKEN_KEY = 'yard-loop-quickbooks-tokens.json'
const STATE_KEY = 'yard-loop-quickbooks-oauth-state.json'
const AUTH_BASE = 'https://appcenter.intuit.com/connect/oauth2'
const TOKEN_URL = 'https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer'
const API_BASE_SANDBOX = 'https://sandbox-quickbooks.api.intuit.com'
const API_BASE_PROD = 'https://quickbooks.api.intuit.com'

function now(){ return Date.now() }
function env(name){ return process.env[name] || '' }
export function quickbooksConfigured(){ return Boolean(env('QUICKBOOKS_CLIENT_ID') && env('QUICKBOOKS_CLIENT_SECRET') && env('QUICKBOOKS_REDIRECT_URL')) }
export function quickbooksMode(){ return (env('QUICKBOOKS_ENVIRONMENT') || env('QUICKBOOKS_ENV') || 'sandbox').toLowerCase() === 'production' ? 'production' : 'sandbox' }
function apiBase(){ return quickbooksMode() === 'production' ? API_BASE_PROD : API_BASE_SANDBOX }
function authHeader(){ return 'Basic ' + Buffer.from(`${env('QUICKBOOKS_CLIENT_ID')}:${env('QUICKBOOKS_CLIENT_SECRET')}`).toString('base64') }
function safeText(v, max=200){ return String(v||'').replace(/[\u0000-\u001f<>]/g,' ').replace(/\s+/g,' ').trim().slice(0,max) }
function money(v){ const n=Number(v||0); return Number.isFinite(n) ? Math.max(0, Math.round(n*100)/100) : 0 }

export async function readQuickBooksTokens(){ return readSecureJson(TOKEN_KEY, null) }
export async function saveQuickBooksTokens(tokens){ return writeSecureJson(TOKEN_KEY, { ...tokens, updatedAt:new Date().toISOString() }) }
export async function clearQuickBooksTokens(){ return writeSecureJson(TOKEN_KEY, { disconnected:true, updatedAt:new Date().toISOString() }) }

export async function createQuickBooksState(){
  if(!secureBlobReady()) throw new Error('Missing BLOB_READ_WRITE_TOKEN. Connect Vercel Blob before QuickBooks OAuth.')
  if(!quickbooksConfigured()) throw new Error('Missing QuickBooks env vars.')
  const state = crypto.randomBytes(24).toString('hex')
  await writeSecureJson(STATE_KEY, { state, createdAt:now(), expiresAt:now()+10*60*1000 })
  return state
}

export async function verifyQuickBooksState(state){
  const saved = await readSecureJson(STATE_KEY, null)
  if(!saved?.state || !state || saved.state !== state || now() > Number(saved.expiresAt||0)) return false
  await writeSecureJson(STATE_KEY, { usedAt:now() })
  return true
}

export function quickBooksAuthUrl(state){
  const url = new URL(AUTH_BASE)
  url.searchParams.set('client_id', env('QUICKBOOKS_CLIENT_ID'))
  url.searchParams.set('redirect_uri', env('QUICKBOOKS_REDIRECT_URL'))
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', 'com.intuit.quickbooks.accounting')
  url.searchParams.set('state', state)
  return url.toString()
}

async function tokenRequest(params){
  const body = new URLSearchParams(params)
  const res = await fetch(TOKEN_URL, { method:'POST', headers:{ Authorization:authHeader(), Accept:'application/json', 'Content-Type':'application/x-www-form-urlencoded' }, body, cache:'no-store' })
  const text = await res.text()
  let data = {}
  try{ data = text ? JSON.parse(text) : {} }catch{ data = { raw:text } }
  if(!res.ok) throw new Error(data.error_description || data.error || `QuickBooks token request failed (${res.status})`)
  return data
}

export async function exchangeQuickBooksCode(code, realmId){
  const data = await tokenRequest({ grant_type:'authorization_code', code, redirect_uri:env('QUICKBOOKS_REDIRECT_URL') })
  const tokens = { access_token:data.access_token, refresh_token:data.refresh_token, realmId, environment:quickbooksMode(), accessTokenExpiresAt:now()+Number(data.expires_in||3600)*1000-120000, refreshTokenExpiresAt:now()+Number(data.x_refresh_token_expires_in||8726400)*1000, connectedAt:new Date().toISOString() }
  await saveQuickBooksTokens(tokens)
  return tokens
}

export async function refreshQuickBooksTokens(existing){
  const current = existing || await readQuickBooksTokens()
  if(!current?.refresh_token) throw new Error('QuickBooks is not connected. Missing refresh token.')
  const data = await tokenRequest({ grant_type:'refresh_token', refresh_token:current.refresh_token })
  const tokens = { ...current, access_token:data.access_token, refresh_token:data.refresh_token || current.refresh_token, accessTokenExpiresAt:now()+Number(data.expires_in||3600)*1000-120000, refreshTokenExpiresAt:data.x_refresh_token_expires_in ? now()+Number(data.x_refresh_token_expires_in)*1000 : current.refreshTokenExpiresAt, lastRefreshAt:new Date().toISOString() }
  await saveQuickBooksTokens(tokens)
  return tokens
}

export async function getQuickBooksAccess(){
  if(!quickbooksConfigured()) throw new Error('QuickBooks env vars are missing.')
  let tokens = await readQuickBooksTokens()
  if(!tokens?.access_token || !tokens?.realmId || tokens.disconnected) throw new Error('QuickBooks is not connected yet. Use /api/quickbooks/connect first.')
  if(now() > Number(tokens.accessTokenExpiresAt||0)) tokens = await refreshQuickBooksTokens(tokens)
  return tokens
}

export async function quickBooksRequest(path, { method='GET', body, retry=true }={}){
  const tokens = await getQuickBooksAccess()
  const url = `${apiBase()}/v3/company/${tokens.realmId}${path}${path.includes('?') ? '&' : '?'}minorversion=75`
  const res = await fetch(url, { method, headers:{ Authorization:`Bearer ${tokens.access_token}`, Accept:'application/json', 'Content-Type':'application/json' }, body: body ? JSON.stringify(body) : undefined, cache:'no-store' })
  if(res.status===401 && retry){ await refreshQuickBooksTokens(tokens); return quickBooksRequest(path, { method, body, retry:false }) }
  const text = await res.text()
  let data = {}
  try{ data = text ? JSON.parse(text) : {} }catch{ data = { raw:text } }
  if(!res.ok) throw new Error(data?.Fault?.Error?.[0]?.Message || data?.Fault?.Error?.[0]?.Detail || `QuickBooks API request failed (${res.status})`)
  return data
}

export async function quickBooksCompanyInfo(){
  const tokens = await getQuickBooksAccess()
  return quickBooksRequest(`/companyinfo/${tokens.realmId}`)
}

function qboEscape(s){ return String(s||'').replace(/'/g,"\\'") }
export async function findQuickBooksCustomerByEmail(email){
  const e = safeText(email,120)
  if(!e) return null
  const query = encodeURIComponent(`select * from Customer where PrimaryEmailAddr = '${qboEscape(e)}' maxresults 1`)
  const data = await quickBooksRequest(`/query?query=${query}`)
  return data?.QueryResponse?.Customer?.[0] || null
}

export async function createQuickBooksCustomer(customer){
  const email = safeText(customer.email,120)
  const existing = email ? await findQuickBooksCustomerByEmail(email) : null
  if(existing) return { customer:existing, created:false }
  const displayName = safeText(customer.name || `${customer.firstName||''} ${customer.lastName||''}`.trim() || customer.address || 'Yard Loop Customer', 100)
  const payload = {
    DisplayName: displayName,
    PrimaryEmailAddr: email ? { Address:email } : undefined,
    PrimaryPhone: customer.phone ? { FreeFormNumber:safeText(customer.phone,30) } : undefined,
    BillAddr: { Line1:safeText(customer.address,120), City:safeText(customer.city,60), CountrySubDivisionCode:safeText(customer.state,20), PostalCode:safeText(customer.zip,20) },
    Notes: safeText(customer.notes || 'Created from Yard Loop CRM', 500)
  }
  Object.keys(payload).forEach(k=>payload[k]===undefined && delete payload[k])
  const data = await quickBooksRequest('/customer', { method:'POST', body:payload })
  return { customer:data.Customer, created:true }
}

export async function createQuickBooksInvoice({ customerRef, amount, description, dueDate }){
  const amt = money(amount)
  if(!customerRef?.value) throw new Error('Missing QuickBooks customer reference.')
  if(amt <= 0) throw new Error('Invoice amount must be greater than $0.')
  const payload = {
    CustomerRef: customerRef,
    DueDate: dueDate || new Date(Date.now()+14*24*60*60*1000).toISOString().slice(0,10),
    Line:[{
      DetailType:'SalesItemLineDetail',
      Amount:amt,
      Description:safeText(description || 'Yard Loop exterior maintenance service plan', 400),
      SalesItemLineDetail:{ ItemRef:{ value:'1', name:'Services' }, Qty:1, UnitPrice:amt }
    }]
  }
  const data = await quickBooksRequest('/invoice', { method:'POST', body:payload })
  return data.Invoice
}

export function publicQuickBooksStatus(tokens){
  return { configured:quickbooksConfigured(), blobReady:secureBlobReady(), connected:Boolean(tokens?.access_token && tokens?.realmId && !tokens?.disconnected), realmIdPresent:Boolean(tokens?.realmId), environment:tokens?.environment || quickbooksMode(), lastRefreshAt:tokens?.lastRefreshAt || null, connectedAt:tokens?.connectedAt || null, accessTokenExpiresAt:tokens?.accessTokenExpiresAt ? new Date(tokens.accessTokenExpiresAt).toISOString() : null, secretValuesHidden:true }
}
