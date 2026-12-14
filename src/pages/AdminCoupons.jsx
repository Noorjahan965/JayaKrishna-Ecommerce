import { useState } from "react";
import { useAsync, useDocumentTitle } from "../hooks";
import { adminApi } from "../services/api";
import { EmptyState, Loading, Notice } from "../components/ui";
import { formatSize } from "../data/products";

function CouponForm({ row, products, states, onSaved, onCancel }) {
  const [f, setF] = useState({
    code: row?.code || "",
    scope: row && row.product_id == null ? "all" : "product",
    product_id: row?.product_id ?? "",
    size_kg: row?.size_kg != null ? String(row.size_kg) : "",
    state_id: row?.state_id ?? "",
    discount_type: row?.discount_type || "percent",
    amount: row?.amount ?? "",
    start_date: row?.start_date || "",
    end_date: row?.end_date || "",
  });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const chosen = products.find((p) => p.id === Number(f.product_id));

  const submit = async (e) => {
    e.preventDefault();
    if (f.scope === "product" && !f.product_id)
      return setErr("Choose a product");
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
        product_id: f.scope === "all" ? null : Number(f.product_id),
        size_kg:
          f.scope === "all" || f.size_kg === "" ? null : Number(f.size_kg),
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
      <div
        className="admin-field"
        style={{ display: "flex", gap: 24, alignItems: "center" }}
      >
        <label style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <input
            type="radio"
            name="scope"
            style={{ width: "auto", margin: 0 }}
            checked={f.scope === "all"}
            onChange={() =>
              setF({ ...f, scope: "all", product_id: "", size_kg: "" })
            }
          />
          All products
        </label>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <input
            type="radio"
            name="scope"
            style={{ width: "auto", margin: 0 }}
            checked={f.scope === "product"}
            onChange={() => setF({ ...f, scope: "product" })}
          />
          Specific product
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
              onChange={(e) =>
                setF({ ...f, product_id: e.target.value, size_kg: "" })
              }
              disabled={f.scope === "all"}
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
            Pack size
            <select
              className="admin-input wide"
              value={f.size_kg}
              onChange={set("size_kg")}
              disabled={f.scope === "all" || !chosen}
            >
              <option value="">All sizes</option>
              {(chosen?.packs || []).map((k) => (
                <option key={k.id} value={String(Number(k.size_kg))}>
                  {formatSize(k.size_kg)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div className="grid-2">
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
  const [order, setOrder] = useState("recent");
  const sorted = data
    ? [...data].sort((a, b) => {
        const diff =
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        return order === "recent" ? -diff : diff;
      })
    : data;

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

      {!data ? (
        <Loading />
      ) : data.length === 0 ? (
        <EmptyState title="No coupons yet">
          Use the button above to add one.
        </EmptyState>
      ) : (
        <>
          <p>
            <label>
              Sort by{" "}
              <select
                className="admin-input"
                value={order}
                onChange={(e) => setOrder(e.target.value)}
              >
                <option value="recent">Recent</option>
                <option value="old">Old</option>
              </select>
            </label>
          </p>
        <div className="table-wrap">
          <table className="spec-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Product</th>
                <th>State</th>
                <th>Pack size</th>
                <th>Discount</th>
                <th>Period</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.id}>
                  <td>
                    <strong>{r.code}</strong>
                  </td>
                  <td>
                    {r.product_name || "All products"}
                  </td>
                  <td>{r.state_name}</td>
                  <td>{r.size_kg != null ? formatSize(r.size_kg) : "—"}</td>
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
        </>
      )}
    </>
  );
}
