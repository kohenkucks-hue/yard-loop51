export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { requireAdmin } from '../../../lib/adminAuth'
import { createQuickBooksCustomer, createQuickBooksInvoice } from '../../../lib/quickbooks'

const MAX_BODY = 25 * 1024
export async function POST(req){
  const denied = requireAdmin(req)
  if(denied) return denied
  try{
    const text = await req.text()
    if(text.length > MAX_BODY) return NextResponse.json({ ok:false, error:'Request body too large.' }, { status:413, headers:{'Cache-Control':'no-store'} })
    const body = text ? JSON.parse(text) : {}
    const customerSource = body.customer || body.lead || body.estimate || body
    const amount = body.amount || body.monthly || body.total || body.estimate?.monthly || body.estimate?.monthlyTotal
    const { customer } = await createQuickBooksCustomer(customerSource)
    const invoice = await createQuickBooksInvoice({ customerRef:{ value:customer.Id, name:customer.DisplayName }, amount, description:body.description || body.memo || 'Yard Loop exterior maintenance service plan', dueDate:body.dueDate })
    return NextResponse.json({ ok:true, quickbooksCustomerId:customer.Id, invoiceId:invoice?.Id, docNumber:invoice?.DocNumber, totalAmt:invoice?.TotalAmt, invoice }, { headers:{'Cache-Control':'no-store'} })
  }catch(e){
    return NextResponse.json({ ok:false, error:e.message }, { status:500, headers:{'Cache-Control':'no-store'} })
  }
}
