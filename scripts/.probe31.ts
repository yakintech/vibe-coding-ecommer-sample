import { getCartView } from "@/lib/services/cart";
async function main() {
  for (const g of ["test31-under-threshold-aaaa", "test31-nothing-to-ship-cccc"]) {
    try { console.log(JSON.stringify(await getCartView({ guestId: g }))); }
    catch (e) { console.error((e as Error).stack); }
  }
  process.exit(0);
}
void main();
