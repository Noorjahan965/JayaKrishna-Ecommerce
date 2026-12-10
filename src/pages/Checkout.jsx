import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAsync, useDocumentTitle } from '../hooks';
import { ordersApi, productsApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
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

export default function Checkout() {
    useDocumentTitle('Checkout');
    const { user, ready } = useAuth();
    const { lines, clear } = useCart();
    const { data: products, loading } = useAsync(productsApi.list);
    const { data: states } = useAsync(ordersApi.states);
    const [form, setForm] = useState({ name: user?.name || '', phone: user?.phone || '', line1: '', line2: '', city: '', pincode: '' });
    const [stateId, setStateId] = useState('');
    const [couponInput, setCouponInput] = useState('');
    const [appliedCoupon, setAppliedCoupon] = useState('');
    const [quote, setQuote] = useState(null);
    const [quoting, setQuoting] = useState(false);
    const [quoteErr, setQuoteErr] = useState(null);
    const [rateId, setRateId] = useState(null);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState(null);
    const [doneId, setDoneId] = useState(null);
    const [method, setMethod] = useState('cod');
    const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

    const userId = user?.id;
    const linesKey = JSON.stringify(lines.map((l) => ({ slug: l.slug, size: l.size, qty: l.qty })));

    // Asks the server for the discount and delivery options whenever the state, coupon or cart changes.
    useEffect(() => {
        if (!userId || !stateId || lines.length === 0) { setQuote(null); setQuoteErr(null); return; }
        let cancelled = false;
        setQuoting(true); setQuoteErr(null);
        ordersApi
            .quote({ lines: JSON.parse(linesKey), stateId: Number(stateId), couponCode: appliedCoupon || undefined })
            .then((q) => {
                if (cancelled) return;
                setQuote(q);
                setRateId((prev) => (q.options.some((o) => o.rateId === prev) ? prev : q.options.length === 1 ? q.options[0].rateId : null));
            })
            .catch((x) => { if (!cancelled) { setQuote(null); setQuoteErr(x.message); } })
            .finally(() => { if (!cancelled) setQuoting(false); });
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [userId, stateId, appliedCoupon, linesKey]);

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
    const couponBad = !!(appliedCoupon && quote?.couponError);
    const canPlace = method === 'cod' && !!stateId && !!quote?.serviceable && !!selected && !quoting && !couponBad;

    const applyCoupon = () => setAppliedCoupon(couponInput.trim().toUpperCase());
    const removeCoupon = () => { setAppliedCoupon(''); setCouponInput(''); };

    const pay = async (e) => {
        e.preventDefault();
        if (!canPlace) return;
        setBusy(true); setErr(null);
        try {
            const address = { ...form, line2: form.line2 || undefined };
            const o = await ordersApi.place({
                lines,
                address,
                stateId: Number(stateId),
                couponCode: appliedCoupon || undefined,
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
                <div className="cart">
                    <form className="form" onSubmit={pay}>
                        <h3>Delivery address</h3>
                        <label><span>Full name</span><input required value={form.name} onChange={set('name')} autoComplete="name" /></label>
                        <label><span>Mobile number</span><input type="tel" required pattern="[0-9+\-\s]{10,15}" value={form.phone} onChange={set('phone')} autoComplete="tel" /></label>
                        <label><span>Address line 1</span><input required value={form.line1} onChange={set('line1')} autoComplete="address-line1" /></label>
                        <label><span>Address line 2 (optional)</span><input value={form.line2} onChange={set('line2')} autoComplete="address-line2" /></label>
                        <label><span>City</span><input required value={form.city} onChange={set('city')} autoComplete="address-level2" /></label>
                        <label>
                            <span>State</span>
                            <select required value={stateId} onChange={(e) => setStateId(e.target.value)}>
                                <option value="">{states ? 'Choose your state' : 'Loading…'}</option>
                                {(states || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                            </select>
                        </label>
                        <label><span>PIN code</span><input required inputMode="numeric" value={form.pincode} onChange={set('pincode')} autoComplete="postal-code" /></label>

                        <h3>Coupon code</h3>
                        <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                            <input
                                value={couponInput}
                                onChange={(e) => setCouponInput(e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyCoupon(); } }}
                                placeholder="Enter coupon code"
                                aria-label="Coupon code"
                            />
                            <button type="button" className="btn btn-outline btn-sm" onClick={applyCoupon}>Apply</button>
                            {appliedCoupon && <button type="button" className="btn btn-outline btn-sm" onClick={removeCoupon}>Remove</button>}
                        </div>
                        {appliedCoupon && !stateId && <p className="small muted">Choose your state to check this coupon.</p>}
                        {appliedCoupon && quote?.coupon && <p className="small">Coupon {quote.coupon.code} applied.</p>}
                        {couponBad && <Notice kind="error">{quote.couponError}</Notice>}

                        <h3>Delivery option</h3>
                        {!stateId && <p className="small muted">Choose your state to see the delivery options.</p>}
                        {stateId && quoting && !quote && <p className="small muted">Checking delivery…</p>}
                        {quoteErr && <Notice kind="error">{quoteErr}</Notice>}
                        {quote && !quote.serviceable && <Notice kind="error">Sorry, we do not deliver to this state yet.</Notice>}
                        {quote?.serviceable && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                                <p className="small muted">Total weight: {quote.weightKg} kg</p>
                                {quote.options.map((o) => (
                                    <label key={o.rateId} style={radioRow}>
                                        <input type="radio" name="delivery" checked={rateId === o.rateId} onChange={() => setRateId(o.rateId)} />
                                        <span>{o.courierName} · {o.deliveryType} · {formatPrice(o.chargePaise / 100)}</span>
                                    </label>
                                ))}
                            </div>
                        )}

                        <h3>Payment method</h3>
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
                        {err && <Notice kind="error">{err}</Notice>}
                        <button className="btn btn-primary" disabled={busy || !canPlace}>
                            {busy ? 'Processing…' : grandPaise !== null ? `Place order · ${formatPrice(grandPaise / 100)}` : 'Place order'}
                        </button>
                    </form>

                    <aside className="cart-summary">
                        <h3>Order summary</h3>
                        <ul className="cart-lines">
                            {rows.map((r) => (
                                <li key={r.slug + r.size}>
                                    <div>
                                        <strong>{r.product?.name || r.slug}</strong>
                                        <span className="muted"> · {formatSize(r.size)} × {r.qty}</span>
                                    </div>
                                    <span>{r.pack?.price != null ? formatPrice(r.pack.price * r.qty) : ''}</span>
                                </li>
                            ))}
                        </ul>
                        <ul className="cart-lines">
                            <li><span>Items</span><span>{formatPrice(quote ? quote.subtotalPaise / 100 : itemsTotal)}</span></li>
                            {quote && quote.discountPaise > 0 && (
                                <li><span>Discount ({quote.coupon?.code})</span><span>− {formatPrice(quote.discountPaise / 100)}</span></li>
                            )}
                            <li><span>Delivery</span><span>{selected ? formatPrice(selected.chargePaise / 100) : '—'}</span></li>
                        </ul>
                        <p className="price-big">{formatPrice(grandPaise !== null ? grandPaise / 100 : itemsTotal)}</p>
                        {grandPaise === null && <p className="small muted">Choose your state and a delivery option to see the final total.</p>}
                    </aside>
                </div>
            </Section>
        </>
    );
}