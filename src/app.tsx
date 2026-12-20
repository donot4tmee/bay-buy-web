import { useEffect, useMemo, useState } from "react";
import { api, type Business, type Product } from "./api.js";
import { restoreSession, signInWithGoogle, signOut } from "./auth.js";

export function App() {
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedBusiness, setSelectedBusiness] = useState<string>("");
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All items");
  const [storeLoading, setStoreLoading] = useState(true);
  const [productsLoading, setProductsLoading] = useState(false);
  const [catalogRetry, setCatalogRetry] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [basket, setBasket] = useState<Record<string, number>>({});
  const [fulfillmentMethod, setFulfillmentMethod] = useState<"pickup" | "delivery">("pickup");
  const [deliveryArea, setDeliveryArea] = useState("");
  const [privateDeliveryDetails, setPrivateDeliveryDetails] = useState("");
  const [submitted, setSubmitted] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<Product | null>(null);
  const [orders, setOrders] = useState<Array<{ uuid: string; status: string; totalAmount: number }>>([]);
  const [role, setRole] = useState<string | null>(
    window.localStorage.getItem("bb_role"),
  );
  const [businessName, setBusinessName] = useState("");
  const [businessArea, setBusinessArea] = useState("");
  const [productName, setProductName] = useState("");
  const [productCategory, setProductCategory] = useState("");
  const [productUnit, setProductUnit] = useState("");
  const [productPrice, setProductPrice] = useState("0");
  const [reports, setReports] = useState<Array<{ uuid: string; targetUuid: string; targetType: string; reason: string; status: string }>>([]);
  const [categories, setCategories] = useState<Array<{ uuid: string; name: string }>>([]);
  const [categoryName, setCategoryName] = useState("");
  const [analytics, setAnalytics] = useState<Array<{ name: string; count: number }>>([]);
  const [retentionDays, setRetentionDays] = useState("365");
  const [configuration, setConfiguration] = useState("");

  useEffect(() => {
    let active = true;
    setStoreLoading(true);
    setError(null);
    void api
      .listBusinesses()
      .then((items) => {
        if (!active) return;
        setBusinesses(items);
        setSelectedBusiness((current) =>
          items.some((business) => business.uuid === current)
            ? current
            : items[0]?.uuid ?? "",
        );
      })
      .catch(() => {
        if (active) setError("We couldn't load local stores right now. Please try again.");
      })
      .finally(() => {
        if (active) setStoreLoading(false);
      });
    return () => {
      active = false;
    };
  }, [catalogRetry]);

  useEffect(() => {
    void restoreSession().then(setRole);
  }, []);

  useEffect(() => {
    if (!selectedBusiness) {
      setProducts([]);
      setProductsLoading(false);
      return;
    }
    let active = true;
    setProductsLoading(true);
    void api
      .listProducts(selectedBusiness)
      .then((items) => {
        if (active) setProducts(items);
      })
      .catch(() => {
        if (active) setError("We couldn't load products for this store.");
      })
      .finally(() => {
        if (active) setProductsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedBusiness, catalogRetry]);

  const marketplaceCategories = useMemo(
    () => ["All items", ...new Set(products.map((product) => product.category))],
    [products],
  );

  const filteredProducts = useMemo(
    () =>
      products.filter((product) =>
        (selectedCategory === "All items" || product.category === selectedCategory) &&
        `${product.name} ${product.category}`.toLowerCase().includes(search.toLowerCase()),
      ),
    [products, search, selectedCategory],
  );
  const basketLines = Object.entries(basket)
    .filter(([, quantity]) => quantity > 0)
    .map(([productUuid, quantity]) => ({ productUuid, quantity }));
  const basketCount = basketLines.reduce((total, line) => total + line.quantity, 0);
  const basketTotal = basketLines.reduce((total, line) => {
    const product = products.find((item) => item.uuid === line.productUuid);
    return total + (product?.price ?? 0) * line.quantity;
  }, 0);

  const addToBasket = (productUuid: string) => {
    setBasket((current) => ({
      ...current,
      [productUuid]: (current[productUuid] ?? 0) + 1,
    }));
    setSubmitted(null);
  };

  const removeFromBasket = (productUuid: string) => {
    setBasket((current) => {
      const next = { ...current };
      if ((next[productUuid] ?? 0) <= 1) delete next[productUuid];
      else next[productUuid] -= 1;
      return next;
    });
  };

  const submitOrder = async () => {
    try {
      setError(null);
      const result = (await api.submitOrder({
        businessUuid: selectedBusiness,
        fulfillmentMethod,
        ...(fulfillmentMethod === "delivery"
          ? { deliveryArea, privateDeliveryDetails }
          : {}),
        lines: basketLines,
      })) as { uuid: string };
      setBasket({});
      setSubmitted(`Order ${result.uuid} submitted.`);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to submit order.");
    }
  };

  const submitReport = async () => {
    if (!reportTarget) return;
    try {
      await api.report({
        targetUuid: reportTarget.uuid,
        targetType: "product",
        reason: "Please review this listing.",
      });
      setReportTarget(null);
      setSubmitted("Report submitted for administrator review.");
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to submit report.");
    }
  };

  const loadOrders = async () => {
    try {
      setError(null);
      setOrders(await api.listOrders());
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to load orders.");
    }
  };

  const saveBusiness = async () => {
    if (!selectedBusiness) return;
    try {
      await api.updateBusiness(selectedBusiness, {
        name: businessName,
        serviceArea: businessArea,
      });
      setSubmitted("Business profile updated.");
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to update the business.");
    }
  };

  const createProduct = async () => {
    if (!selectedBusiness) return;
    try {
      await api.createProduct(selectedBusiness, {
        name: productName,
        category: productCategory,
        unitLabel: productUnit,
        price: Number(productPrice),
        isAvailable: true,
      });
      setProducts(await api.listProducts(selectedBusiness));
      setSubmitted("Product created.");
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to create the product.");
    }
  };

  const loadAdminData = async () => {
    try {
      setReports(await api.listReports());
      setCategories(await api.listCategories());
      setAnalytics(await api.categoryAnalytics());
      setConfiguration(JSON.stringify(await api.listConfiguration()));
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to load administrator data.");
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#" aria-label="Bay-Buy home">
            <span className="brand-mark">BB</span>
            <span>Bay-Buy</span>
          </a>
          <form
            className="site-search"
            role="search"
            onSubmit={(event) => event.preventDefault()}
          >
            <input
              aria-label="Search products"
              placeholder="Search groceries and local stores"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <button type="submit">Search</button>
          </form>
          <div className="header-actions">
            <span className="location-note">Baybay City</span>
            {role ? (
              <button className="account-button" onClick={() => void signOut().then(() => setRole(null))}>
                Sign out
              </button>
            ) : (
              <button className="account-button" onClick={() => void signInWithGoogle()}>
                Sign in
              </button>
            )}
            <a className="cart-link" href="#basket">
              Basket <span>{basketCount}</span>
            </a>
          </div>
        </div>
        <nav className="category-nav" aria-label="Product categories">
          {marketplaceCategories.map((category) => (
            <button
              className={selectedCategory === category ? "category-link active" : "category-link"}
              key={category}
              onClick={() => setSelectedCategory(category)}
            >
              {category}
            </button>
          ))}
        </nav>
      </header>

      <main className="page-content">
        <section className="hero">
          <div className="hero-copy">
            <p className="hero-kicker">Your neighborhood marketplace</p>
            <h1>Good finds, closer to home.</h1>
            <p>Discover groceries from local Baybay businesses and choose how to get your order.</p>
            <a className="primary-link" href="#catalog">Explore local stores</a>
          </div>
          <div className="hero-art" aria-hidden="true">
            <span className="hero-art-circle circle-one" />
            <span className="hero-art-circle circle-two" />
            <span className="hero-art-label">Shop local<br />Bay-Buy</span>
          </div>
        </section>

        <section className="benefit-strip" aria-label="Marketplace benefits">
          <div><span className="benefit-dot" /> Verified local businesses</div>
          <div><span className="benefit-dot" /> One store per basket</div>
          <div><span className="benefit-dot" /> Pickup or supported delivery</div>
        </section>

        {error && (
          <div className="alert-banner" role="alert">
            <span>{error}</span>
            <button className="text-button" onClick={() => setCatalogRetry((value) => value + 1)}>
              Try again
            </button>
          </div>
        )}

        <section className="shop-layout" id="catalog">
          <div className="listing-column">
            <div className="section-heading">
              <div>
                <p className="section-kicker">Made for Baybay</p>
                <h2>Shop local groceries</h2>
              </div>
              <span className="result-count">
                {productsLoading ? "Loading listings..." : `${filteredProducts.length} items`}
              </span>
            </div>

            <div className="filter-bar">
              <label>
                Choose a store
                <select
                  value={selectedBusiness}
                  onChange={(event) => setSelectedBusiness(event.target.value)}
                  disabled={storeLoading || businesses.length === 0}
                >
                  {businesses.map((business) => (
                    <option value={business.uuid} key={business.uuid}>
                      {business.name} · {business.serviceArea}
                    </option>
                  ))}
                  {businesses.length === 0 && <option value="">No stores available</option>}
                </select>
              </label>
              <label>
                Find a product
                <input
                  placeholder="Try a product or category"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
            </div>

            <div className="category-pills" aria-label="Filter by category">
              {marketplaceCategories.map((category) => (
                <button
                  className={selectedCategory === category ? "category-pill selected" : "category-pill"}
                  key={category}
                  onClick={() => setSelectedCategory(category)}
                >
                  {category}
                </button>
              ))}
            </div>

            <div className="product-grid" aria-live="polite">
              {filteredProducts.map((product, index) => (
                <article className="product-card" key={product.uuid}>
                  <div className="product-art" data-tone={index % 4} aria-hidden="true">
                    <span>{product.category.slice(0, 1).toUpperCase() || "B"}</span>
                    <small>Local listing</small>
                  </div>
                  <div className="product-info">
                    <p className="product-category">{product.category}</p>
                    <h3>{product.name}</h3>
                    <p className="product-unit">{product.unitLabel}</p>
                    <div className="product-buy-row">
                      <strong>PHP {product.price.toFixed(2)}</strong>
                      <button onClick={() => addToBasket(product.uuid)}>Add</button>
                    </div>
                    <button className="report-link" onClick={() => setReportTarget(product)}>
                      Report listing
                    </button>
                  </div>
                </article>
              ))}
              {!productsLoading && filteredProducts.length === 0 && (
                <div className="empty-state">
                  <span className="empty-mark" aria-hidden="true">BB</span>
                  <h3>{products.length ? "No matching items" : "The shelves are quiet for now"}</h3>
                  <p>
                    {error
                      ? "Store listings will appear when the marketplace service is available."
                      : products.length
                        ? "Try another search or category."
                        : "Products from verified local stores will appear here."}
                  </p>
                  {(search || selectedCategory !== "All items") && (
                    <button
                      className="secondary-button"
                      onClick={() => {
                        setSearch("");
                        setSelectedCategory("All items");
                      }}
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          <aside className="panel basket-panel" id="basket">
            <div className="panel-heading">
              <div>
                <p className="section-kicker">Your order</p>
                <h2>Basket <span className="count-badge">{basketCount}</span></h2>
              </div>
            </div>
            {basketLines.length === 0 ? (
              <p className="basket-empty">Add an item from a local store to get started.</p>
            ) : (
              <div className="basket-lines">
                {basketLines.map((line) => {
                  const product = products.find((item) => item.uuid === line.productUuid);
                  if (!product) return null;
                  return (
                    <div className="basket-line" key={line.productUuid}>
                      <div>
                        <strong>{product.name}</strong>
                        <span>PHP {product.price.toFixed(2)}</span>
                      </div>
                      <div className="quantity-control">
                        <button aria-label={`Remove one ${product.name}`} onClick={() => removeFromBasket(product.uuid)}>
                          -
                        </button>
                        <span>{line.quantity}</span>
                        <button aria-label={`Add one ${product.name}`} onClick={() => addToBasket(product.uuid)}>
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <label>
              Fulfillment
              <select
                value={fulfillmentMethod}
                onChange={(event) =>
                  setFulfillmentMethod(event.target.value as "pickup" | "delivery")
                }
              >
                <option value="pickup">Pickup</option>
                <option value="delivery">Delivery</option>
              </select>
            </label>
            {fulfillmentMethod === "delivery" && (
              <div className="delivery-fields">
                <label>
                  Delivery area
                  <input value={deliveryArea} onChange={(event) => setDeliveryArea(event.target.value)} />
                </label>
                <label>
                  Private delivery details
                  <input
                    value={privateDeliveryDetails}
                    onChange={(event) => setPrivateDeliveryDetails(event.target.value)}
                  />
                </label>
              </div>
            )}
            <div className="basket-total">
              <span>Estimated subtotal</span>
              <strong>PHP {basketTotal.toFixed(2)}</strong>
            </div>
            <button
              className="checkout-button"
              disabled={basketLines.length === 0}
              onClick={() => void submitOrder()}
            >
              Continue to order
            </button>
            {submitted && <p className="success-message">{submitted}</p>}
            <p className="basket-note">Your basket can include items from one store.</p>
          </aside>
        </section>

        <section className="panel order-panel">
          <div className="panel-heading">
            <div>
              <p className="section-kicker">Order updates</p>
              <h2>My orders</h2>
            </div>
            <button className="secondary-button" onClick={() => void loadOrders()}>
              Refresh orders
            </button>
          </div>
          {orders.length === 0 ? (
            <p className="muted-copy">Your submitted orders will show here.</p>
          ) : (
            orders.map((order) => (
              <div className="order-row" key={order.uuid}>
                <span>Order {order.uuid}</span>
                <span className="status-pill">{order.status}</span>
                <strong>PHP {order.totalAmount.toFixed(2)}</strong>
              </div>
            ))
          )}
        </section>

        {(role === "business" || role === "platform_admin" || role === "system_admin") && (
          <section className="panel management-panel">
            <div className="panel-heading">
              <div>
                <p className="section-kicker">For local businesses</p>
                <h2>Business management</h2>
              </div>
            </div>
            <div className="form-grid">
              <label>
                Store name
                <input value={businessName} onChange={(event) => setBusinessName(event.target.value)} />
              </label>
              <label>
                Service area
                <input value={businessArea} onChange={(event) => setBusinessArea(event.target.value)} />
              </label>
            </div>
            <button onClick={() => void saveBusiness()}>Save profile</button>
            <h3>Add a product</h3>
            <div className="form-grid">
              <label>Name<input value={productName} onChange={(event) => setProductName(event.target.value)} /></label>
              <label>Category<input value={productCategory} onChange={(event) => setProductCategory(event.target.value)} /></label>
              <label>Unit<input value={productUnit} onChange={(event) => setProductUnit(event.target.value)} /></label>
              <label>Price<input type="number" min="0" value={productPrice} onChange={(event) => setProductPrice(event.target.value)} /></label>
            </div>
            <button onClick={() => void createProduct()}>Create product</button>
          </section>
        )}

        {(role === "platform_admin" || role === "system_admin") && (
          <section className="panel management-panel">
            <div className="panel-heading">
              <div>
                <p className="section-kicker">Platform tools</p>
                <h2>Administration</h2>
              </div>
              <button className="secondary-button" onClick={() => void loadAdminData()}>
                Load admin data
              </button>
            </div>
            <button
              onClick={() => {
                if (selectedBusiness) {
                  void api.verifyBusiness(selectedBusiness).then(() => setSubmitted("Business verified."));
                }
              }}
            >
              Verify selected business
            </button>
            <h3>Reports</h3>
            {reports.map((report) => (
              <p key={report.uuid}>
                {report.targetType}: {report.reason} ({report.status})
                <button onClick={() => void api.updateReportStatus(report.uuid, "resolved").then(loadAdminData)}>
                  Resolve
                </button>
              </p>
            ))}
            <h3>Categories</h3>
            {categories.map((category) => <p key={category.uuid}>{category.name}</p>)}
            <label>
              New category
              <input value={categoryName} onChange={(event) => setCategoryName(event.target.value)} />
            </label>
            <button onClick={() => void api.createCategory(categoryName).then(loadAdminData)}>
              Create category
            </button>
            <h3>Thresholded analytics</h3>
            {analytics.map((item) => <p key={item.name}>{item.name}: {item.count}</p>)}
          </section>
        )}

        {role === "system_admin" && (
          <section className="panel management-panel">
            <div className="panel-heading">
              <div>
                <p className="section-kicker">System tools</p>
                <h2>Configuration and retention</h2>
              </div>
            </div>
            <pre className="configuration-data">{configuration}</pre>
            <label>
              Retention days
              <input
                type="number"
                min="30"
                value={retentionDays}
                onChange={(event) => setRetentionDays(event.target.value)}
              />
            </label>
            <button onClick={() => void api.runRetention(Number(retentionDays))}>Run retention</button>
            <button onClick={() => void api.backup().then((value) => setSubmitted(JSON.stringify(value)))}>
              Generate backup snapshot
            </button>
          </section>
        )}
      </main>

      {reportTarget && (
        <div className="dialog-backdrop">
          <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="report-title">
            <h2 id="report-title">Report this listing?</h2>
            <p>{reportTarget.name} will be sent to the marketplace moderation team for review.</p>
            <div className="dialog-actions">
              <button className="secondary-button" onClick={() => setReportTarget(null)}>Cancel</button>
              <button onClick={() => void submitReport()}>Submit report</button>
            </div>
          </div>
        </div>
      )}
      <footer className="site-footer">Bay-Buy · Supporting local stores in Baybay City</footer>
    </div>
  );
}
