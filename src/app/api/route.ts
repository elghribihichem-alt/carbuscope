import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import { NextResponse } from "next/server";

async function matrixHandleGET() {
  return NextResponse.json({ message: "Hello, world!" });
}
export const GET=withMatrix(matrixHandleGET)
