export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { requireAdmin } from '../../../lib/adminAuth'
import { readQuickBooksTokens, publicQuickBooksStatus } from '../../../lib/quickbooks'

export async function GET(req){
  const denied = requireAdmin(req)
  if(denied) return denied
  const tokens = await readQuickBooksTokens()
  return NextResponse.json({ ok:true, implemented:true, ...publicQuickBooksStatus(tokens), routes:['/api/quickbooks/connect','/api/quickbooks/callback','/api/quickbooks/status','/api/quickbooks/test','/api/quickbooks/sync-customer','/api/quickbooks/create-invoice','/api/quickbooks/disconnect'], note:'QuickBooks OAuth, token refresh, company test, customer sync, and invoice creation are wired. Test in sandbox before production.' }, { headers:{'Cache-Control':'no-store'} })
}
