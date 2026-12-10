import { Fragment, useState } from "react";
import { useAsync, useDocumentTitle } from "../hooks";
import { adminApi } from "../services/api";
import { EmptyState, Loading, Notice } from "../components/ui";
import { formatPrice, formatSize } from "../data/products";

// Add or edit the coupon for one package: a code and a rupee discount.
function PackCouponForm({ pack, row, onSaved, onCancel }) {
  const [code, setCode] = useState(row?.code || "");
  const [amount, setAmount] = useState(row?.amount ?? "");
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const value = Number(amount);
    if (!code.trim()) return setErr("Enter a coupon code");
    if (!Number.isFinite(value) || value <= 0) return setErr("Enter a discount above 0");
    if (pack.price != null && value > Number(pack.price))
      return setErr("The discount cannot be more than the package price");
    setBusy(true);
    setErr(null);
    try {
      await adminApi.savePackageCoupon(
        row?.id,
        row ? { code, amount: value } : { pack_id: pack.id, code, amount: value },
      );
      onSaved();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", padding: "8px 0" }}
    >
      <input
        className="admin-input"
        placeholder="Code e.g. MAIDA25"
        maxLength={30}
        value={code}
        onChange={(e) => setCode(e.target.value)}
      />
      <input
        className="admin-input"
        type="number"
        min="0.01"
        step="0.01"
        placeholder="Discount ₹"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
      />
      <button className="btn btn-primary btn-sm" disabled={busy}>
        {busy ? "Saving…" : "Save"}
      </button>
      <button type="button" className="btn btn-outline btn-sm" onClick={onCancel}>
        Cancel
      </button>
      {err && <Notice kind="error">{err}</Notice>}
    </form>
  );
}

// Every product, with each of its packages and that package's own coupon.
function PackageCoupons({ products, coupons, onChanged }) {
  const [open, setOpen] = useState(null); // pack id whose form is open
  const [msg, setMsg] = useState(null);
  if (!products || !coupons) return <Loading />;
  if (products.length === 0) return <EmptyState title="No products yet">Add products first.</EmptyState>;

  const byPack = new Map(coupons.filter((c) => c.pack_id).map((c) => [c.pack_id, c]));

  const toggle = async (row) => {
    setMsg(null);
    try {
      await adminApi.savePackageCoupon(row.id, { is_active: !row.is_active });
      onChanged();
    } catch (e) {
      setMsg(e.message);
    }
  };
  const del = async (row) => {
    if (!window.confirm(`Delete coupon "${row.code}"?`)) return;
    setMsg(null);
    try {
      await adminApi.deleteCoupon(row.id);
      onChanged();
    } catch (e) {
      setMsg(e.message);
    }
  };

  return (
    <>
      <p className="small muted">
        Each package can have its own coupon. A coupon works only on the package it was made for.
      </p>
      {msg && <Notice kind="error">{msg}</Notice>}
      {products.map((p) => (
        <div key={p.id} className="card" style={{ marginBottom: 16 }}>
          <h3>{p.name}</h3>
          <p className="small muted">{p.brand}</p>
          <div className="table-wrap">
            <table className="spec-table">
              <thead>
                <tr>
                  <th>Package</th>
                  <th>SKU</th>
                  <th>Original price</th>
                  <th>Coupon</th>
                  <th>Coupon discount</th>
                  <th>Final price</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {p.packs.map((k) => {
                  const row = byPack.get(k.id);
                  const price = k.price == null ? null : Number(k.price);
                  const active = !!row && row.is_active;
                  const final = active && price != null ? Math.max(0, price - Number(row.amount)) : price;
                  return (
                    <Fragment key={k.id}>
                      <tr>
                        <td>{formatSize(k.size_kg)}</td>
                        <td>{k.sku}</td>
                        <td style={{ textDecoration: active ? "line-through" : "none", color: active ? "#999" : "inherit" }}>
                          {price == null ? "Not set" : formatPrice(price)}
                        </td>
                        <td>{row ? <strong>{row.code}</strong> : "—"}</td>
                        <td>{row ? `-${formatPrice(Number(row.amount))}` : "—"}</td>
                        <td>
                          <strong>{final == null ? "—" : formatPrice(final)}</strong>
                        </td>
                        <td>{row ? (row.is_active ? "Active" : "Disabled") : "No coupon"}</td>
                        <td className="actions-cell">
                          {row ? (
                            <>
                              <button
                                className="btn btn-outline btn-sm"
                                onClick={() => setOpen(open === k.id ? null : k.id)}
                              >
                                Edit
                              </button>{" "}
                              <button className="btn btn-outline btn-sm" onClick={() => toggle(row)}>
                                {row.is_active ? "Disable" : "Enable"}
                              </button>{" "}
                              <button className="btn btn-outline btn-sm" onClick={() => del(row)}>
                                Delete
                              </button>
                            </>
                          ) : (
                            <button
                              className="btn btn-accent btn-sm"
                              disabled={price == null}
                              title={price == null ? "Set a price for this package first" : ""}
                              onClick={() => setOpen(k.id)}
                            >
                              + Add coupon
                            </button>
                          )}
                        </td>
                      </tr>
                      {open === k.id && (
                        <tr>
                          <td colSpan={8}>
                            <PackCouponForm
                              key={row?.id ?? "new"}
                              pack={k}
                              row={row}
                              onSaved={() => {
                                setOpen(null);
                                onChanged();
                              }}
                              onCancel={() => setOpen(null)}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </>
  );
}

function CouponForm({ row, products, states, onSaved, onCancel }) {
  const [f, setF] = useState({
    code: row?.code || "",
    product_id: row?.product_id ?? "",
    state_id: row?.state_id ?? "",
    discount_type: row?.discount_type || "percent",
    amount: row?.amount ?? "",
    start_date: row?.start_date || "",
    end_date: row?.end_date || "",
  });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (!f.product_id) return setErr("Choose a product");
    if (!f.state_id) return setErr("Choose a state");
    if (f.end_date < f.start_date)
      return setErr("End date cannot be before the start date");
    const amount = Number(f.amount);
    if (!Number.isFinite(amount) || amount <= 0)
      return setErr("Enter a discount above 0");
    if (f.discount_type === "percent" && amount > 100)
      return setErr("A percentage discount cannot be more than 100");
    setBusy(true);
    setErr(null);
    try {
      await adminApi.saveCoupon(row?.id, {
        code: f.code,
        product_id: Number(f.product_id),
        state_id: Number(f.state_id),
        discount_type: f.discount_type,
        amount,
        start_date: f.start_date,
        end_date: f.end_date,
      });
      onSaved();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card" onSubmit={submit} style={{ marginBottom: 24 }}>
      <h3>{row ? "Edit coupon" : "Add new coupon"}</h3>
      <div className="admin-field">
        <label>
          Coupon code * (e.g. KILI10)
          <input
            className="admin-input wide"
            required
            minLength={3}
            maxLength={30}
            value={f.code}
            onChange={set("code")}
          />
        </label>
      </div>
      <div className="grid-2">
        <div className="admin-field">
          <label>
            Product *
            <select
              className="admin-input wide"
              required
              value={f.product_id}
              onChange={set("product_id")}
            >
              <option value="">Choose a product</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="admin-field">
          <label>
            State *
            <select
              className="admin-input wide"
              required
              value={f.state_id}
              onChange={set("state_id")}
            >
              <option value="">Choose a state</option>
              {states.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div className="grid-2">
        <div className="admin-field">
          <label>
            Discount type *
            <select
              className="admin-input wide"
              value={f.discount_type}
              onChange={set("discount_type")}
            >
              <option value="percent">Percentage (%)</option>
              <option value="fixed">Fixed amount (₹)</option>
            </select>
          </label>
        </div>
        <div className="admin-field">
          <label>
            {f.discount_type === "percent" ? "Percentage *" : "Amount in ₹ *"}
            <input
              className="admin-input wide"
              type="number"
              min="0.01"
              step="0.01"
              required
              value={f.amount}
              onChange={set("amount")}
            />
          </label>
        </div>
      </div>
      <div className="grid-2">
        <div className="admin-field">
          <label>
            Start date *
            <input
              className="admin-input wide"
              type="date"
              required
              value={f.start_date}
              onChange={set("start_date")}
            />
          </label>
        </div>
        <div className="admin-field">
          <label>
            End date *
            <input
              className="admin-input wide"
              type="date"
              required
              value={f.end_date}
              onChange={set("end_date")}
            />
          </label>
        </div>
      </div>
      {err && <Notice kind="error">{err}</Notice>}
      <p>
        <button className="btn btn-primary" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>{" "}
        <button type="button" className="btn btn-outline" onClick={onCancel}>
          Cancel
        </button>
      </p>
    </form>
  );
}

export function AdminCoupons() {
  useDocumentTitle("Special Coupons");
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState(null); // null | 'new' | a row
  const [msg, setMsg] = useState(null);
  const { data: products } = useAsync(adminApi.catalogProducts);
  const { data: states } = useAsync(adminApi.states);
  const { data, error } = useAsync(adminApi.coupons, [tick]);
  // The list below shows only product-wide coupons. Package coupons appear in the section above.
  const legacy = data ? data.filter((r) => !r.pack_id) : null;

  const ready = products && states;
  const saved = () => {
    setEditing(null);
    setTick((t) => t + 1);
  };
  const del = async (row) => {
    if (!window.confirm(`Delete coupon "${row.code}"?`)) return;
    setMsg(null);
    try {
      await adminApi.deleteCoupon(row.id);
      setTick((t) => t + 1);
    } catch (e) {
      setMsg(e.message);
    }
  };

  return (
    <>
      <h2>Special Coupons</h2>
      <PackageCoupons
        products={products}
        coupons={data}
        onChanged={() => setTick((t) => t + 1)}
      />
      <h3>Product-wide coupons</h3>
      <p>
        <button
          className="btn btn-accent btn-sm"
          disabled={!ready}
          onClick={() => setEditing("new")}
        >
          + Add coupon
        </button>
      </p>
      {ready && (products.length === 0 || states.length === 0) && (
        <Notice kind="error">Add at least one product and one state first.</Notice>
      )}

      {editing && ready && (
        <CouponForm
          key={editing === "new" ? "new" : editing.id}
          row={editing === "new" ? null : editing}
          products={products}
          states={states}
          onSaved={saved}
          onCancel={() => setEditing(null)}
        />
      )}
      {msg && <Notice kind="error">{msg}</Notice>}
      {error && <Notice kind="error">{error.message}</Notice>}

      {!legacy ? (
        <Loading />
      ) : legacy.length === 0 ? (
        <EmptyState title="No coupons yet">
          Use the button above to add one.
        </EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="spec-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Product</th>
                <th>State</th>
                <th>Discount</th>
                <th>Period</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {legacy.map((r) => (
                <tr key={r.id}>
                  <td>
                    <strong>{r.code}</strong>
                  </td>
                  <td>{r.product_name}</td>
                  <td>{r.state_name}</td>
                  <td>
                    {r.discount_type === "percent"
                      ? `${r.amount}%`
                      : `₹${r.amount}`}
                  </td>
                  <td>
                    {r.start_date} to {r.end_date}
                  </td>
                  <td className="actions-cell">
                    <button
                      className="btn btn-outline btn-sm"
                      onClick={() => {
                        setMsg(null);
                        setEditing(r);
                      }}
                    >
                      Edit
                    </button>
                    <button
                      className="btn btn-outline btn-sm"
                      onClick={() => del(r)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}