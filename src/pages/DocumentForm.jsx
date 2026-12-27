import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Building2, CalendarClock, Check, History, Minus, Plus, Search, Trash2, UserRound } from 'lucide-react'
import { DOC_TYPES, createDocument, getDefaultCompany, getLastPrices, listCustomers, listProducts } from '../lib/api'
import { GST_PERCENT, addDays, computeTotals, formatDate, initials, money, today } from '../lib/format'
import { EmptyState, ErrorBanner, Field, Loading } from '../components/ui'
import { CustomerModal, ProductModal } from '../components/RecordModals'
import { productsFor } from '../lib/productFields'
import { PAYMENT_METHODS } from '../lib/expenseFields'

const STEPS = ['Customer', 'Products', 'Details']

// ISO date + n days (n counted from the invoice date, not today)
const plusDays = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d + n)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}

export default function DocumentForm({ type }) {
  const t = DOC_TYPES[type]
  const navigate = useNavigate()

  const [company, setCompany] = useState(null)
  const [customers, setCustomers] = useState([])
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [step, setStep] = useState(0)
  const [customer, setCustomer] = useState(null)
  const [items, setItems] = useState([]) // { product_id, name, unit, qty, unit_price }
  const [date, setDate] = useState(today())
  const [validUntil, setValidUntil] = useState(addDays(15))
  const [discount, setDiscount] = useState('0')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [modal, setModal] = useState(null) // 'customer' | 'product'
  // Last rate per product for the selected customer: { [product_id]: { price, date, invoiceNo } }
  const [lastPrices, setLastPrices] = useState({})
  // Invoice payment: received now, or the date the customer will pay
  const [received, setReceived] = useState(false)
  const [payMethod, setPayMethod] = useState('Cash')
  const [payRef, setPayRef] = useState('')
  const [dueDate, setDueDate] = useState('')

  // When the customer changes, load their last rates and re-price lines the user hasn't typed over
  useEffect(() => {
    if (!customer) return
    let live = true
    setLastPrices({})
    getLastPrices(customer.id)
      .then((map) => {
        if (!live) return
        setLastPrices(map)
        setItems((prev) =>
          prev.map((i) => {
            if (i.edited) return i
            const last = map[i.product_id]
            const base = products.find((p) => p.id === i.product_id)?.price ?? i.unit_price
            return { ...i, unit_price: String(last ? last.price : base) }
          }),
        )
      })
      .catch(() => live && setLastPrices({}))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer?.id])

  useEffect(() => {
    Promise.all([getDefaultCompany(), listCustomers(), listProducts()])
      .then(([co, cu, pr]) => {
        setCompany(co)
        setCustomers(cu)
        setProducts(pr)
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  const totals = useMemo(() => computeTotals(items, discount, GST_PERCENT), [items, discount])

  if (loading) return <Loading />
  if (!company) {
    return (
      <EmptyState
        icon={Building2}
        title="Company details missing"
        text={error || 'Add your company details first. They appear on every document.'}
        action={
          <Link to="/settings" className="btn btn-primary btn-sm">
            Open settings
          </Link>
        }
      />
    )
  }

  function addProduct(p) {
    setItems((prev) => {
      if (prev.some((i) => i.product_id === p.id)) {
        return prev.map((i) => (i.product_id === p.id ? { ...i, qty: String((Number(i.qty) || 0) + 1) } : i))
      }
      const last = lastPrices[p.id]
      return [...prev, { product_id: p.id, name: p.name, unit: p.unit, qty: '1', unit_price: String(last ? last.price : p.price) }]
    })
  }

  const updateItem = (id, field, value) =>
    setItems((prev) =>
      prev.map((i) => (i.product_id === id ? { ...i, [field]: value, ...(field === 'unit_price' ? { edited: true } : {}) } : i)),
    )
  const stepQty = (id, delta) =>
    setItems((prev) =>
      prev.map((i) => (i.product_id === id ? { ...i, qty: String(Math.max(1, (Number(i.qty) || 0) + delta)) } : i)),
    )
  const removeItem = (id) => setItems((prev) => prev.filter((i) => i.product_id !== id))

  const itemsValid = items.length > 0 && items.every((i) => Number(i.qty) > 0 && Number(i.unit_price) >= 0)
  const discountValid = totals.discount >= 0 && totals.discount <= totals.subtotal
  const isInvoice = type === 'invoice'
  const dueValid = Boolean(dueDate) && dueDate >= date
  const refValid = payMethod === 'Cash' || payRef.trim() !== ''
  const paymentValid = !isInvoice || (received ? refValid : dueValid)
  const canCreate = customer && itemsValid && discountValid && date && paymentValid

  const canOpen = (i) => i === 0 || (i === 1 && customer) || (i === 2 && customer && itemsValid)

  async function handleCreate() {
    setSaving(true)
    setError('')
    try {
      const id = await createDocument(type, {
        companyId: company.id,
        customerId: customer.id,
        items,
        date,
        validUntil,
        discount,
        taxPercent: GST_PERCENT,
        notes,
        payment: isInvoice
          ? received
            ? { status: 'paid', method: payMethod, reference: payRef.trim() }
            : { status: 'unpaid', dueDate }
          : undefined,
      })
      navigate(`${t.path}/${id}`, { replace: true })
    } catch (e) {
      setError(e.message)
      setSaving(false)
    }
  }

  return (
    <>
      <div className="page-header">
        <div>
          <Link to={t.path} className="back-link">
            <ArrowLeft size={15} /> {t.plural}
          </Link>
          <h1>New {t.label.toLowerCase()}</h1>
        </div>
      </div>

      <div className="builder">
        <div className="builder-main">
          <ol className="stepper">
            {STEPS.map((s, i) => (
              <li key={s}>
                <button
                  className={i === step ? 'current' : i < step ? 'done' : ''}
                  disabled={!canOpen(i)}
                  onClick={() => setStep(i)}
                >
                  <span className="step-dot">{i < step ? <Check size={13} strokeWidth={3} /> : i + 1}</span>
                  {s}
                </button>
              </li>
            ))}
          </ol>

          <ErrorBanner message={error} />

          {step === 0 && (
            <CustomerStep
              customers={customers}
              selected={customer}
              onSelect={(c) => {
                setCustomer(c)
                setStep(1)
              }}
              onNew={() => setModal('customer')}
            />
          )}

          {step === 1 && (
            <div className="card">
              <div className="card-head card-head-tight">
                <div>
                  <h3>Add products</h3>
                  <p className="text-secondary">Click a product to add it. Click again to increase quantity.</p>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => setModal('product')}>
                  <Plus size={15} /> New product
                </button>
              </div>

              <ProductPicker products={productsFor(products, customer.id)} items={items} onAdd={addProduct} lastPrices={lastPrices} />

              {items.length > 0 && (
                <div className="lines">
                  <div className="lines-head">
                    <span>Item</span>
                    <span>Qty</span>
                    <span>Price</span>
                    <span className="num">Amount</span>
                    <span />
                  </div>
                  {items.map((i) => (
                    <div key={i.product_id} className="line">
                      <div className="line-name">
                        <span className="strong">{i.name}</span>
                        <RateNote item={i} last={lastPrices[i.product_id]} />
                      </div>
                      <div className="qty">
                        <button type="button" onClick={() => stepQty(i.product_id, -1)} aria-label="Decrease">
                          <Minus size={13} />
                        </button>
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          value={i.qty}
                          className={Number(i.qty) > 0 ? '' : 'invalid'}
                          onChange={(e) => updateItem(i.product_id, 'qty', e.target.value)}
                        />
                        <button type="button" onClick={() => stepQty(i.product_id, 1)} aria-label="Increase">
                          <Plus size={13} />
                        </button>
                      </div>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        className={`input input-num ${Number(i.unit_price) >= 0 && i.unit_price !== '' ? '' : 'invalid'}`}
                        value={i.unit_price}
                        onChange={(e) => updateItem(i.product_id, 'unit_price', e.target.value)}
                      />
                      <span className="num strong">{money((Number(i.qty) || 0) * (Number(i.unit_price) || 0))}</span>
                      <button className="icon-btn danger" onClick={() => removeItem(i.product_id)} aria-label="Remove">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="card-actions">
                <button className="btn btn-secondary" onClick={() => setStep(0)}>
                  Back
                </button>
                <button className="btn btn-primary" disabled={!itemsValid} onClick={() => setStep(2)}>
                  Continue
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="card">
              <div className="card-head card-head-tight">
                <div>
                  <h3>Details</h3>
                  <p className="text-secondary">{isInvoice ? 'Dates, discount, tax, notes and payment.' : 'Dates, discount, tax and notes.'}</p>
                </div>
              </div>
              <div className="form-grid">
                <Field label={`${t.label} date`}>
                  <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
                </Field>
                {type === 'quotation' ? (
                  <Field label="Valid until">
                    <input
                      type="date"
                      className="input"
                      value={validUntil}
                      min={date}
                      onChange={(e) => setValidUntil(e.target.value)}
                    />
                  </Field>
                ) : (
                  <div />
                )}
                <Field label="Discount (Rs)" hint={discountValid ? null : 'Cannot be more than the subtotal'}>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className={`input ${discountValid ? '' : 'invalid'}`}
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                  />
                </Field>
                <Field label="GST">
                  <div className="input input-locked">
                    <span>{GST_PERCENT}%</span>
                    <span className="text-muted">{money(totals.tax)}</span>
                  </div>
                </Field>
                <div className="span-2">
                  <Field label="Notes">
                    <textarea
                      rows={3}
                      className="input"
                      placeholder="Payment terms, delivery details… (optional)"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </Field>
                </div>
              </div>

              {isInvoice && (
                <div className="pay">
                  <span className="field-label">Payment</span>
                  <label className={`cash-confirm pay-received ${received ? 'checked' : ''}`}>
                    <input type="checkbox" checked={received} onChange={(e) => setReceived(e.target.checked)} />
                    <span className="cash-box" aria-hidden="true">
                      <Check size={14} strokeWidth={3} />
                    </span>
                    <span className="cell-stack">
                      <span className="strong">I have received payment</span>
                      <span className="text-muted">
                        {received ? 'Invoice will be marked Paid.' : 'Leave unticked if the customer will pay later.'}
                      </span>
                    </span>
                    <span className="pay-amount">{money(totals.total)}</span>
                  </label>

                  {received ? (
                    <div className="pay-fields pay-fields-now">
                      <div className="pay-methods" role="radiogroup" aria-label="Payment method">
                        {PAYMENT_METHODS.map((m) => (
                          <button
                            key={m}
                            type="button"
                            role="radio"
                            aria-checked={payMethod === m}
                            className={`chip ${payMethod === m ? 'selected' : ''}`}
                            onClick={() => setPayMethod(m)}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                      {payMethod !== 'Cash' && (
                        <Field label="Transaction / reference no." hint={refValid ? null : 'Required for non-cash payments'}>
                          <input
                            className={`input ${refValid ? '' : 'invalid'}`}
                            placeholder="e.g. TID 123456 or cheque no."
                            value={payRef}
                            onChange={(e) => setPayRef(e.target.value)}
                          />
                        </Field>
                      )}
                    </div>
                  ) : (
                    <div className="pay-fields">
                      <Field
                        label="Payment expected on"
                        hint={!dueDate ? 'Pick the date the customer will pay' : dueValid ? null : 'Cannot be before the invoice date'}
                      >
                        <input
                          type="date"
                          className={`input ${dueDate && !dueValid ? 'invalid' : ''}`}
                          value={dueDate}
                          min={date}
                          onChange={(e) => setDueDate(e.target.value)}
                        />
                      </Field>
                      <div className="pay-quick">
                        {[7, 15, 30, 45].map((d) => {
                          const v = plusDays(date, d)
                          return (
                            <button
                              key={d}
                              type="button"
                              className={`chip ${dueDate === v ? 'selected' : ''}`}
                              onClick={() => setDueDate(v)}
                            >
                              {d} days
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="card-actions">
                <button className="btn btn-secondary" onClick={() => setStep(1)} disabled={saving}>
                  Back
                </button>
                <button className="btn btn-primary" onClick={handleCreate} disabled={!canCreate || saving}>
                  {saving ? 'Creating…' : `Create ${t.label.toLowerCase()}`}
                </button>
              </div>
            </div>
          )}
        </div>

        <aside className="builder-aside">
          <div className="card summary">
            <div className="summary-block">
              <div className="summary-label">
                From <span className="tag">Auto-selected</span>
              </div>
              <div className="party">
                <div className="party-icon">
                  <Building2 size={16} />
                </div>
                <div>
                  <div className="strong">{company.name}</div>
                  <div className="text-muted">{company.phone || company.address}</div>
                </div>
              </div>
            </div>

            <div className="summary-block">
              <div className="summary-label">Bill to</div>
              {customer ? (
                <div className="party">
                  <div className="avatar avatar-sm avatar-soft">{initials(customer.name)}</div>
                  <div>
                    <div className="strong">{customer.name}</div>
                    <div className="text-muted">{[customer.contact_person, customer.city].filter(Boolean).join(' · ')}</div>
                    {customer.ntn && <div className="text-muted">NTN {customer.ntn}</div>}
                  </div>
                </div>
              ) : (
                <div className="party text-muted">
                  <div className="party-icon">
                    <UserRound size={16} />
                  </div>
                  No customer selected
                </div>
              )}
            </div>

            <div className="summary-block">
              <div className="summary-label">
                Summary · {items.length} item{items.length === 1 ? '' : 's'}
              </div>
              <div className="sum-row">
                <span>Subtotal</span>
                <span>{money(totals.subtotal)}</span>
              </div>
              {totals.discount > 0 && (
                <div className="sum-row">
                  <span>Discount</span>
                  <span>− {money(totals.discount)}</span>
                </div>
              )}
              {GST_PERCENT > 0 && (
                <div className="sum-row">
                  <span>GST ({GST_PERCENT}%)</span>
                  <span>{money(totals.tax)}</span>
                </div>
              )}
              <div className="sum-row sum-total">
                <span>Total</span>
                <span>{money(totals.total)}</span>
              </div>
              {isInvoice && step === 2 && (
                <div className={`sum-pay ${received ? 'sum-pay-paid' : 'sum-pay-due'}`}>
                  {received ? (
                    <>
                      <Check size={15} strokeWidth={2.5} /> Paid now · {payMethod}
                    </>
                  ) : (
                    <>
                      <CalendarClock size={15} /> {dueDate ? `Due ${formatDate(dueDate)}` : 'Payment date not set'}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

      {modal === 'customer' && (
        <CustomerModal
          customers={customers}
          onClose={() => setModal(null)}
          onSaved={(c) => {
            setCustomers((prev) => [...prev, c].sort((a, b) => a.name.localeCompare(b.name)))
            setCustomer(c)
            setModal(null)
            setStep(1)
          }}
        />
      )}
      {modal === 'product' && (
        <ProductModal
          existing={products}
          customerId={customer?.id}
          onClose={() => setModal(null)}
          onSaved={(p) => {
            setProducts((prev) => [...prev, p].sort((a, b) => a.name.localeCompare(b.name)))
            addProduct(p)
            setModal(null)
          }}
        />
      )}
    </>
  )
}

function CustomerStep({ customers, selected, onSelect, onNew }) {
  const [q, setQ] = useState('')
  const needle = q.toLowerCase()
  const filtered = customers.filter((c) => [c.name, c.contact_person, c.phone, c.city, c.ntn].some((v) => v?.toLowerCase().includes(needle)))

  return (
    <div className="card">
      <div className="card-head card-head-tight">
        <div>
          <h3>Select customer</h3>
          <p className="text-secondary">Who is this for?</p>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={onNew}>
          <Plus size={15} /> New customer
        </button>
      </div>

      <div className="input-icon">
        <Search size={16} />
        <input
          autoFocus
          className="input"
          placeholder="Search by company, contact, phone or city"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      {customers.length === 0 ? (
        <EmptyState icon={UserRound} title="No customers yet" text="Add your first customer to continue." />
      ) : (
        <div className="choice-grid">
          {filtered.map((c) => (
            <button key={c.id} className={`choice ${selected?.id === c.id ? 'selected' : ''}`} onClick={() => onSelect(c)}>
              <div className="avatar avatar-sm avatar-soft">{initials(c.name)}</div>
              <div className="choice-text">
                <span className="strong">{c.name}</span>
                <span className="text-muted">{[c.contact_person, c.city].filter(Boolean).join(' · ') || '—'}</span>
              </div>
              {selected?.id === c.id && <Check size={16} className="choice-check" />}
            </button>
          ))}
          {filtered.length === 0 && <p className="text-muted">No customers match “{q}”.</p>}
        </div>
      )}
    </div>
  )
}

// Under each line: where the rate came from
function RateNote({ item, last }) {
  if (item.edited) return <span className="rate-note rate-manual">Custom rate · per {item.unit}</span>
  if (last && Number(item.unit_price) === last.price) {
    return (
      <span className="rate-note rate-last" title={`From ${last.invoiceNo}`}>
        <History size={12} /> Last rate · {formatDate(last.date)}
      </span>
    )
  }
  return <span className="text-muted">Catalog rate · per {item.unit}</span>
}

function ProductPicker({ products, items, onAdd, lastPrices = {} }) {
  const [q, setQ] = useState('')
  const needle = q.toLowerCase()
  const filtered = products.filter((p) => [p.name, p.sku].some((v) => v?.toLowerCase().includes(needle)))
  const qtyOf = (id) => items.find((i) => i.product_id === id)?.qty

  return (
    <>
      <div className="input-icon">
        <Search size={16} />
        <input className="input" placeholder="Search product or SKU" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {products.length === 0 ? (
        <p className="text-muted picker-empty">No products in the catalog yet.</p>
      ) : (
        <div className="product-grid">
          {filtered.map((p) => {
            const qty = qtyOf(p.id)
            const last = lastPrices[p.id]
            return (
              <button key={p.id} className={`product-tile ${qty ? 'selected' : ''}`} onClick={() => onAdd(p)}>
                <span className="strong">{p.name}</span>
                <span className="text-muted">
                  {p.sku || '—'} · Stock {Number(p.stock ?? 0)}
                </span>
                <span className="product-price">
                  {money(last ? last.price : p.price)} <span className="text-muted">/ {p.unit}</span>
                </span>
                {last && (
                  <span className="rate-note rate-last">
                    <History size={12} /> Last rate · {formatDate(last.date)}
                    {last.price !== Number(p.price) && <s className="text-muted">{money(p.price)}</s>}
                  </span>
                )}
                {qty && <span className="product-qty">{qty}</span>}
              </button>
            )
          })}
        </div>
      )}
    </>
  )
}
