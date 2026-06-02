export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { requireAdmin } from '../../../lib/adminAuth'
import { clearQuickBooksTokens } from '../../../lib/quickbooks'

export async function POST(req){
  const denied = requireAdmin(req)
  if(denied) return denied
  await clearQuickBooksTokens()
  return NextResponse.json({ ok:true, disconnected:true }, { headers:{'Cache-Control':'no-store'} })
}
