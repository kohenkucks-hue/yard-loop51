export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { requireAdmin } from '../../../lib/adminAuth'
import { createQuickBooksCustomer } from '../../../lib/quickbooks'

const MAX_BODY = 25 * 1024
export async function POST(req){
  const denied = requireAdmin(req)
  if(denied) return denied
  try{
    const text = await req.text()
    if(text.length > MAX_BODY) return NextResponse.json({ ok:false, error:'Request body too large.' }, { status:413, headers:{'Cache-Control':'no-store'} })
    const body = text ? JSON.parse(text) : {}
    const source = body.customer || body.lead || body.estimate || body
    if(!source?.name && !source?.email && !source?.address) return NextResponse.json({ ok:false, error:'Missing customer, lead, or estimate details.' }, { status:400, headers:{'Cache-Control':'no-store'} })
    const result = await createQuickBooksCustomer(source)
    return NextResponse.json({ ok:true, created:result.created, quickbooksCustomerId:result.customer?.Id, displayName:result.customer?.DisplayName, customer:result.customer }, { headers:{'Cache-Control':'no-store'} })
  }catch(e){
    return NextResponse.json({ ok:false, error:e.message }, { status:500, headers:{'Cache-Control':'no-store'} })
  }
}
