// Older return address; kept so any link already out there still works. New sign-ins return to "/".
import { handleMultiportReturn } from '../../../_lib/multiport.js';

export async function onRequestGet(context) {
  return handleMultiportReturn(context);
}
