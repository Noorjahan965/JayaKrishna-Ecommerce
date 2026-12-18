import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAsync, useDocumentTitle } from '../hooks';
import { ordersApi, productsApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { company } from '../data/site';
import { formatPrice, formatSize } from '../data/products';
import { Loading, Notice, PageHero, Section } from '../components/ui';

function loadRazorpay() {
    return new Promise((resolve, reject) => {
        if (window.Razorpay) return resolve();
        const s = document.createElement('script');
        s.src = 'https://checkout.razorpay.com/v1/checkout.js';
        s.onload = resolve;
        s.onerror = () => reject(new Error('Could not load the payment window. Please try again.'));
        document.body.appendChild(s);
    });
}

const radioRow = { display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' };
const invoiceBox = { maxWidth: 980, margin: '0 auto', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow-sm)', padding: 'clamp(18px, 3vw, 32px)' };
const sectionTitle = { margin: '28px 0 12px', paddingBottom: 8, borderBottom: '2px solid var(--brand-700)', fontSize: '1.05rem', color: 'var(--brand-800)' };
const num = { textAlign: 'right', whiteSpace: 'nowrap' };
const totalRow = { display: 'flex', justifyContent: 'space-between', gap: 16, padding: '8px 0', borderBottom: '1px solid var(--border)' };
const couponInputStyle = { padding: '8px 10px', minHeight: 40, width: 150, textTransform: 'uppercase' };

// A cart line's key, and a size comparison that works in grams so 0.25 and 250 g match.
const lineKey = (l) => `${l.slug}:${Math.round(l.size * 1000)}`;
const sameSize = (a, b) => Math.round(a * 1000) === Math.round(b * 1000);

export default function Checkout() {
    useDocumentTitle('Checkout');
    const { user, ready } = useAuth();
    const { lines, clear } = useCart();
    const { data: products, loading } = useAsync(productsApi.list);
    const { data: states } = useAsync(ordersApi.states);
    const [form, setForm] = useState({ name: user?.name || '', phone: user?.phone || '', line1: '', line2: '', city: '', pincode: '' });
    const [stateId, setStateId] = useState('');
    // The coupon the customer picked for each cart line, keyed by product and pack size.
    const [couponByLine, setCouponByLine] = useState({});
    // The code being typed on each line, before Apply is clicked.
    const [couponDraft, setCouponDraft] = useState({});
    const [quote, setQuote] = useState(null);
    const [quoting, setQuoting] = useState(false);
    const [quoteErr, setQuoteErr] = useState(null);
    const [rateId, setRateId] = useState(null);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState(null);
    const [doneId, setDoneId] = useState(null);
    const [method, setMethod] = useState('cod');
    const [pinMsg, setPinMsg] = useState(null);
    const [pinOk, setPinOk] = useState(false);
    const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

    const userId = user?.id;
    // Every cart line, with its chosen coupon. The server checks each coupon against its product and size.
    const quoteLines = lines.map((l) => ({ slug: l.slug, size: l.size, qty: l.qty, couponCode: couponByLine[lineKey(l)] || undefined }));
    const linesKey = JSON.stringify(quoteLines);

    // Asks the server for the discounts and delivery options whenever the state, coupons or cart change.
    useEffect(() => {
        if (!userId || !stateId || lines.length === 0) { setQuote(null); setQuoteErr(null); return; }
        let cancelled = false;
        setQuoting(true); setQuoteErr(null);
        ordersApi
            .quote({ lines: JSON.parse(linesKey), stateId: Number(stateId) })
            .then((q) => {
                if (cancelled) return;
                setQuote(q);
                setRateId((prev) => (q.options.some((o) => o.rateId === prev) ? prev : q.options.length === 1 ? q.options[0].rateId : null));
            })
            .catch((x) => { if (!cancelled) { setQuote(null); setQuoteErr(x.message); } })
            .finally(() => { if (!cancelled) setQuoting(false); });
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [userId, stateId, linesKey]);

    // Forget coupon choices for products that have left the cart.
    useEffect(() => {
        const live = new Set(lines.map(lineKey));
        setCouponByLine((prev) => {
            const kept = Object.fromEntries(Object.entries(prev).filter(([k]) => live.has(k)));
            return Object.keys(kept).length === Object.keys(prev).length ? prev : kept;
        });
    }, [lines]);

    // Checks the PIN code (first three digits) against the areas we deliver to.
    useEffect(() => {
        const pin = form.pincode.trim();
        setPinOk(false);
        if (!pin) { setPinMsg(null); return; }
        if (!/^[0-9]{6}$/.test(pin)) { setPinMsg('Enter a 6-digit PIN code'); return; }
        if (!stateId) { setPinMsg(null); return; }
        let cancelled = false;
        ordersApi
            .pincodeCheck(stateId, pin)
            .then((r) => { if (cancelled) return; setPinOk(r.ok); setPinMsg(r.ok ? null : r.message); })
            .catch((x) => { if (!cancelled) setPinMsg(x.message); });
        return () => { cancelled = true; };
    }, [form.pincode, stateId]);

    if (!ready || loading) return <Section><Loading /></Section>;
    if (!user) return <Navigate to="/login" replace state={{ from: '/checkout' }} />;
    if (doneId) {
        return (
            <>
                <PageHero title="Thank you!" crumb="Checkout" />
                <Section>
                    <Notice kind="ok">Your order #{doneId} has been placed. You can pay in cash when it is delivered. <Link to="/orders">View my orders</Link></Notice>
                </Section>
            </>
        );
    }
    if (lines.length === 0) return <Navigate to="/cart" replace />;

    const rows = lines.map((l) => {
        const p = (products || []).find((x) => x.slug === l.slug);
        return { ...l, product: p, pack: p?.packs.find((k) => k.size === l.size) };
    });
    // Display only. The server works out the real amounts from its own prices and rules.
    const itemsTotal = rows.reduce((n, r) => n + (r.pack?.price ?? 0) * r.qty, 0);
    const selected = quote?.options.find((o) => o.rateId === rateId) || null;
    const grandPaise = quote && selected ? quote.subtotalPaise - quote.discountPaise + selected.chargePaise : null;
    const couponBad = (quote?.couponErrors?.length || 0) > 0;
    const canPlace = method === 'cod' && !!stateId && pinOk && !!quote?.serviceable && !!selected && !quoting && !couponBad;
    // The server's breakdown for one cart line, and any coupon error on it.
    const quoteItem = (l) => (quote?.items || []).find((i) => i.slug === l.slug && sameSize(i.size, l.size));
    const lineError = (l) => (quote?.couponErrors || []).find((e) => e.slug === l.slug && sameSize(e.size, l.size));
    // Sets or clears the coupon applied to one line. The server checks it on the next quote.
    const chooseCoupon = (l, code) => setCouponByLine((prev) => {
        const next = { ...prev };
        if (code) next[lineKey(l)] = code;
        else delete next[lineKey(l)];
        return next;
    });
    const setDraft = (l, text) => setCouponDraft((prev) => ({ ...prev, [lineKey(l)]: text }));
    const applyCoupon = (l) => {
        const code = (couponDraft[lineKey(l)] || '').trim().toUpperCase();
        if (!code) return;
        chooseCoupon(l, code);
        setDraft(l, '');
    };
    const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

    const pay = async (e) => {
        e.preventDefault();
        if (!canPlace) return;
        setBusy(true); setErr(null);
        try {
            const address = { ...form, line2: form.line2 || undefined };
            const o = await ordersApi.place({
                lines: quoteLines,
                address,
                stateId: Number(stateId),
                rateId,
                paymentMethod: 'cod',
            });

            if (o.mode === 'cod') {
                // Cash on delivery: nothing to pay now.
            } else if (o.mode === 'mock') {
                await ordersApi.mockPay(o.orderId);
            } else {
                await loadRazorpay();
                await new Promise((resolve, reject) => {
                    const rzp = new window.Razorpay({
                        key: o.keyId,
                        amount: o.amount,
                        currency: o.currency,
                        order_id: o.razorpayOrderId,
                        name: 'Jayakrishna Flour Mill',
                        description: `Order #${o.orderId}`,
                        prefill: { name: user.name, email: user.email, contact: form.phone },
                        handler: async (r) => {
                            try { await ordersApi.verify(o.orderId, r); resolve(); } catch (x) { reject(x); }
                        },
                        modal: { ondismiss: () => reject(new Error('Payment was cancelled.')) },
                    });
                    rzp.open();
                });
            }
            clear();
            setDoneId(o.orderId);
        } catch (x) {
            setErr(x.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <>
            <PageHero title="Checkout" crumb="Shop" />
            <Section>
                <form className="form" onSubmit={pay} style={{ ...invoiceBox, gridTemplateColumns: 'minmax(0, 1fr)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
                        <div>
                            <p className="eyebrow" style={{ margin: 0 }}>Bill</p>
                            <h3 style={{ margin: 0 }}>{company.name}</h3>
                        </div>
                        <p className="small muted" style={{ margin: 0 }}>Date: {today}</p>
                    </div>

                    <h3 style={sectionTitle}>Customer and delivery details</h3>
                    <div className="form-grid">
                        <label><span>Full name</span><input required value={form.name} onChange={set('name')} autoComplete="name" /></label>
                        <label><span>Mobile number</span><input type="tel" required pattern="[0-9+\-\s]{10,15}" value={form.phone} onChange={set('phone')} autoComplete="tel" /></label>
                        <label className="full"><span>Address line 1</span><input required value={form.line1} onChange={set('line1')} autoComplete="address-line1" /></label>
                        <label className="full"><span>Address line 2 (optional)</span><input value={form.line2} onChange={set('line2')} autoComplete="address-line2" /></label>
                        <label><span>City</span><input required value={form.city} onChange={set('city')} autoComplete="address-level2" /></label>
                        <label>
                            <span>State</span>
                            <select required value={stateId} onChange={(e) => setStateId(e.target.value)}>
                                <option value="">{states ? 'Choose your state' : 'Loading…'}</option>
                                {(states || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                            </select>
                        </label>
                        <label><span>PIN code</span><input required inputMode="numeric" maxLength={6} value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, '') })} autoComplete="postal-code" /></label>
                        {pinMsg && <div className="full"><Notice kind="error">{pinMsg}</Notice></div>}
                    </div>

                    <h3 style={sectionTitle}>Products</h3>
                    {!stateId && <p className="small muted" style={{ margin: '0 0 10px' }}>Choose your state above to enter a coupon code for a product.</p>}
                    <div className="table-wrap">
                        <table className="spec-table">
                            <thead>
                                <tr>
                                    <th>Product</th>
                                    <th>Package</th>
                                    <th style={num}>Quantity</th>
                                    <th style={num}>Unit price</th>
                                    <th>Coupon</th>
                                    <th style={num}>Discount</th>
                                    <th style={num}>Subtotal</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((r) => {
                                    const qi = quoteItem(r);
                                    const lineErr = lineError(r);
                                    const name = r.product?.name || r.slug;
                                    const unit = qi ? qi.unitPaise / 100 : (r.pack?.price ?? null);
                                    const original = qi ? qi.subtotalPaise / 100 : (r.pack?.price != null ? r.pack.price * r.qty : null);
                                    const off = qi?.discountPaise > 0;
                                    const chosen = couponByLine[lineKey(r)] || '';
                                    const draft = couponDraft[lineKey(r)] || '';
                                    return (
                                        <tr key={lineKey(r)}>
                                            <td><strong>{name}</strong></td>
                                            <td>{formatSize(r.size)}</td>
                                            <td style={num}>{r.qty}</td>
                                            <td style={num}>{unit != null ? formatPrice(unit) : '—'}</td>
                                            <td>
                                                {!stateId && <span className="small muted">Choose your state first</span>}
                                                {stateId && chosen && (
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                                        <strong>{chosen}</strong>
                                                        <button type="button" className="btn btn-outline btn-sm" onClick={() => chooseCoupon(r, '')}>Remove</button>
                                                    </div>
                                                )}
                                                {stateId && !chosen && (
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                                        <input
                                                            aria-label={`Coupon code for ${name} ${formatSize(r.size)}`}
                                                            placeholder="Coupon code"
                                                            autoComplete="off"
                                                            value={draft}
                                                            onChange={(e) => setDraft(r, e.target.value)}
                                                            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyCoupon(r); } }}
                                                            style={couponInputStyle}
                                                        />
                                                        <button type="button" className="btn btn-outline btn-sm" onClick={() => applyCoupon(r)} disabled={!draft.trim()}>Apply</button>
                                                    </div>
                                                )}
                                                {lineErr && <div className="small" style={{ color: 'var(--danger)', marginTop: 6 }}>{lineErr.message}</div>}
                                            </td>
                                            <td style={num}>
                                                {off ? (
                                                    <>
                                                        <span>− {formatPrice(qi.discountPaise / 100)}</span>
                                                        <div className="small muted">{formatPrice(qi.discountPerPackPaise / 100)} × {r.qty}</div>
                                                    </>
                                                ) : (qi ? formatPrice(0) : '—')}
                                            </td>
                                            <td style={num}>
                                                {off && original != null && <div className="small muted" style={{ textDecoration: 'line-through' }}>{formatPrice(original)}</div>}
                                                <strong>{qi ? formatPrice((qi.unitPaise * qi.qty - qi.discountPaise) / 100) : (original != null ? formatPrice(original) : '—')}</strong>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    <h3 style={sectionTitle}>Delivery option</h3>
                    {!stateId && <p className="small muted">Choose your state to see the delivery options.</p>}
                    {stateId && quoting && !quote && <p className="small muted">Checking delivery…</p>}
                    {quoteErr && <Notice kind="error">{quoteErr}</Notice>}
                    {quote && !quote.serviceable && <Notice kind="error">Sorry, we do not deliver to this state yet.</Notice>}
                    {quote?.serviceable && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                            <p className="small muted">Total weight: {formatSize(quote.weightKg)}</p>
                            {quote.options.map((o) => (
                                <label key={o.rateId} style={radioRow}>
                                    <input type="radio" name="delivery" checked={rateId === o.rateId} onChange={() => setRateId(o.rateId)} />
                                    <span>{o.courierName} · {o.deliveryType} · {formatPrice(o.chargePaise / 100)}</span>
                                </label>
                            ))}
                        </div>
                    )}

                    <h3 style={sectionTitle}>Payment method</h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                        <label style={radioRow}>
                            <input type="radio" name="method" checked={method === 'cod'} onChange={() => setMethod('cod')} />
                            <span>Cash on Delivery</span>
                        </label>
                        <label style={radioRow}>
                            <input type="radio" name="method" checked={method === 'online'} onChange={() => setMethod('online')} />
                            <span>Online Payment</span>
                        </label>
                        {method === 'online' && (
                            <p className="small muted">We are working on it. Online payment will be available soon. Please choose Cash on Delivery for now.</p>
                        )}
                    </div>

                    <h3 style={sectionTitle}>Bill summary</h3>
                    <div style={{ maxWidth: 420, marginRight: 'auto' }}>
                        <div style={totalRow}><span>Subtotal</span><span>{formatPrice(quote ? quote.subtotalPaise / 100 : itemsTotal)}</span></div>
                        <div style={totalRow}><span>Total coupon discounts</span><span>{quote ? `− ${formatPrice(quote.discountPaise / 100)}` : '—'}</span></div>
                        <div style={totalRow}><span>Delivery charges</span><span>{selected ? formatPrice(selected.chargePaise / 100) : '—'}</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 16, padding: '14px 16px', marginTop: 14, borderRadius: 'var(--radius-sm)', background: 'var(--accent-100)', border: '2px solid var(--brand-700)' }}>
                            <strong style={{ color: 'var(--brand-800)' }}>Final payable amount</strong>
                            <span style={{ fontSize: '1.7rem', fontWeight: 800, color: 'var(--brand-700)' }}>{formatPrice(grandPaise !== null ? grandPaise / 100 : itemsTotal)}</span>
                        </div>
                        {grandPaise === null && <p className="small muted" style={{ marginTop: 8 }}>Choose your state and a delivery option to see the final total.</p>}
                    </div>

                    <div style={{ maxWidth: 420, marginRight: 'auto', marginTop: 16 }}>
                        {couponBad && <Notice kind="error">Remove the coupon marked in the product table to place your order.</Notice>}
                        {err && <Notice kind="error">{err}</Notice>}
                        <button className="btn btn-primary" style={{ width: '100%' }} disabled={busy || !canPlace}>
                            {busy ? 'Processing…' : grandPaise !== null ? `Place order · ${formatPrice(grandPaise / 100)}` : 'Place order'}
                        </button>
                    </div>
                </form>
            </Section>
        </>
    );
}
