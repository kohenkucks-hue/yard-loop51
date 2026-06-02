export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { requireAdmin } from '../../../lib/adminAuth'
import { quickBooksCompanyInfo } from '../../../lib/quickbooks'

export async function POST(req){
  const denied = requireAdmin(req)
  if(denied) return denied
  try{
    const data = await quickBooksCompanyInfo()
    return NextResponse.json({ ok:true, companyName:data?.CompanyInfo?.CompanyName || null, companyInfo:data?.CompanyInfo || null, secretValuesHidden:true }, { headers:{'Cache-Control':'no-store'} })
  }catch(e){
    return NextResponse.json({ ok:false, error:e.message }, { status:500, headers:{'Cache-Control':'no-store'} })
  }
}
