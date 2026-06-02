export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { verifyQuickBooksState, exchangeQuickBooksCode } from '../../../lib/quickbooks'

export async function GET(req){
  const url = new URL(req.url)
  const code = url.searchParams.get('code')
  const realmId = url.searchParams.get('realmId')
  const state = url.searchParams.get('state')
  const error = url.searchParams.get('error')
  if(error) return NextResponse.json({ ok:false, error }, { status:400, headers:{'Cache-Control':'no-store'} })
  if(!code || !realmId || !state) return NextResponse.json({ ok:false, error:'Missing QuickBooks callback code, realmId, or state.' }, { status:400, headers:{'Cache-Control':'no-store'} })
  const valid = await verifyQuickBooksState(state)
  if(!valid) return NextResponse.json({ ok:false, error:'Invalid or expired QuickBooks OAuth state.' }, { status:403, headers:{'Cache-Control':'no-store'} })
  try{
    await exchangeQuickBooksCode(code, realmId)
    const site = process.env.NEXT_PUBLIC_SITE_URL || url.origin
    return NextResponse.redirect(`${site}/rep?tab=integrations&quickbooks=connected`, { headers:{'Cache-Control':'no-store'} })
  }catch(e){
    return NextResponse.json({ ok:false, error:e.message }, { status:500, headers:{'Cache-Control':'no-store'} })
  }
}
