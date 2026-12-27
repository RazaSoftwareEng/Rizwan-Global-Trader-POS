// invoices: newest first. Returns { [product_id]: { price, date, invoiceNo } } using each product's newest line.
export function pickLatestPrices(invoices, items) {
  const rank = new Map(invoices.map((inv, idx) => [inv.id, idx])) // 0 = newest
  const out = {}
  for (const it of items) {
    if (!it.product_id || !rank.has(it.invoice_id)) continue
    const r = rank.get(it.invoice_id)
    if (out[it.product_id] && out[it.product_id].rank <= r) continue
    const inv = invoices[r]
    out[it.product_id] = { rank: r, price: Number(it.unit_price), date: inv.invoice_date, invoiceNo: inv.invoice_no }
  }
  return out
}
