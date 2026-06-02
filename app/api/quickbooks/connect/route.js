export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { requireAdmin } from '../../../lib/adminAuth'
import { createQuickBooksState, quickBooksAuthUrl } from '../../../lib/quickbooks'

export async function GET(req){
  const denied = requireAdmin(req)
  if(denied) return denied
  try{
    const state = await createQuickBooksState()
    const authorizeUrl = quickBooksAuthUrl(state)
    const url = new URL(req.url)
    const wantsJson = url.searchParams.get('mode') === 'json' || String(req.headers.get('accept')||'').includes('application/json')
    if(wantsJson) return NextResponse.json({ ok:true, authorizeUrl, secretValuesHidden:true }, { headers:{'Cache-Control':'no-store'} })
    return NextResponse.redirect(authorizeUrl, { headers:{'Cache-Control':'no-store'} })
  }catch(e){
    return NextResponse.json({ ok:false, error:e.message }, { status:500, headers:{'Cache-Control':'no-store'} })
  }
}
