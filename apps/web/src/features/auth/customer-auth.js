function authDestination() {
  const next = new URLSearchParams(location.search).get("next");
  const allowed = ["checkout.html", "cart.html", "customer-account.html", "products.html", "index.html"];
  return allowed.includes(next) || /^product\.html\?id=[1-9]\d*$/.test(next || "") ? next : "customer-account.html";
}
const authNext = new URLSearchParams(location.search).get("next");
if (authNext) document.querySelectorAll('a[href="register.html"], a[href="login.html"], a[href="forgot-password.html"]').forEach(link => { link.search = new URLSearchParams({next: authDestination()}).toString(); });
const apiRequest = (path, options) => window.YMApi.request(path, options);

function showMessage(element, text, kind = "error") {
  element.textContent = text;
  element.dataset.kind = kind;
  element.hidden = false;
}

function setBusy(form, busy, busyText) {
  const button = form.querySelector('button[type="submit"]');
  if (!button) return;
  if (busy) {
    button.dataset.originalText = button.innerHTML;
    button.disabled = true;
    button.textContent = busyText;
  } else {
    button.disabled = false;
    if (button.dataset.originalText) button.innerHTML = button.dataset.originalText;
  }
}

async function submitForm(form, message, busyText, action) {
  message.hidden = true;
  if (!form.checkValidity()) {
    showMessage(message, "Vui lòng kiểm tra lại các thông tin bắt buộc.");
    form.reportValidity();
    return null;
  }
  setBusy(form, true, busyText);
  try {
    return await action();
  } catch (error) {
    showMessage(message, error.message);
    return null;
  } finally {
    setBusy(form, false);
  }
}

document.querySelectorAll(".password-toggle").forEach(button => button.addEventListener("click", () => {
  const input = button.parentElement.querySelector("input");
  const visible = input.type === "password";
  input.type = visible ? "text" : "password";
  button.textContent = visible ? "Ẩn" : "Hiện";
  button.setAttribute("aria-label", visible ? "Ẩn mật khẩu" : "Hiện mật khẩu");
}));

const loginForm = document.querySelector("#login-form");
if (loginForm) {
  apiRequest("/auth/session").then(({ customer }) => {
    if (customer) location.replace(authDestination());
  }).catch(() => {});
  loginForm.addEventListener("submit", async event => {
    event.preventDefault();
    const message = document.querySelector("#login-message");
    const result = await submitForm(loginForm, message, "Đang đăng nhập…", async () => {
      await apiRequest("/auth/login", { method: "POST", body: JSON.stringify({
        email: loginForm.elements.email.value.trim(),
        password: loginForm.elements.password.value,
        rememberMe: loginForm.elements.remember.checked
      }) });
      location.href = authDestination();
    });
    if (result !== null) message.hidden = true;
  });
}

const registerForm = document.querySelector("#register-form");
if (registerForm) registerForm.addEventListener("submit", async event => {
  event.preventDefault();
  const message = document.querySelector("#register-message");
  if (registerForm.elements.password.value !== registerForm.elements.confirmPassword.value) {
    showMessage(message, "Hai lần nhập mật khẩu chưa khớp. Vui lòng nhập lại.");
    registerForm.elements.confirmPassword.focus();
    return;
  }
  await submitForm(registerForm, message, "Đang tạo tài khoản…", async () => {
    await apiRequest("/auth/register", {
      method: "POST",
      body: JSON.stringify({
        fullName: registerForm.elements.name.value.trim(),
        email: registerForm.elements.email.value.trim(),
        phone: registerForm.elements.phone.value.trim(),
        password: registerForm.elements.password.value
      })
    });
    location.href = authDestination();
    return true;
  });
});

const forgotForm = document.querySelector("#forgot-form");
if (forgotForm) forgotForm.addEventListener("submit", async event => {
  event.preventDefault();
  const message = document.querySelector("#forgot-message");
  const result = await submitForm(forgotForm, message, "Đang gửi…", async () =>
    apiRequest("/auth/password/forgot", { method: "POST", body: JSON.stringify({ email: forgotForm.elements.email.value.trim() }) })
  );
  if (!result) return;
  forgotForm.hidden = true;
  document.querySelector("#forgot-success").hidden = false;
  if (result.debugResetUrl) {
    const link = document.querySelector("#forgot-reset-link");
    link.href = result.debugResetUrl;
    link.hidden = false;
    document.querySelector("#forgot-success-copy").textContent = "Máy chủ chưa cấu hình email. Trong môi trường phát triển, dùng liên kết dùng một lần bên dưới để xem luồng đặt lại mật khẩu.";
  }
});

const resetForm = document.querySelector("#reset-form");
if (resetForm) {
  const query = new URLSearchParams(location.search);
  resetForm.elements.email.value = query.get("email") || "";
  resetForm.elements.token.value = query.get("token") || "";
  resetForm.addEventListener("submit", async event => {
    event.preventDefault();
    const message = document.querySelector("#reset-message");
    if (resetForm.elements.password.value !== resetForm.elements.confirmPassword.value) {
      showMessage(message, "Hai lần nhập mật khẩu chưa khớp. Vui lòng nhập lại.");
      resetForm.elements.confirmPassword.focus();
      return;
    }
    const result = await submitForm(resetForm, message, "Đang cập nhật…", async () =>
      apiRequest("/auth/password/reset", {
        method: "POST",
        body: JSON.stringify({ email: resetForm.elements.email.value.trim(), token: resetForm.elements.token.value.trim(), password: resetForm.elements.password.value })
      })
    );
    if (!result) return;
    resetForm.hidden = true;
    const success = document.querySelector("#reset-success");
    success.querySelector("p").textContent = result.message;
    success.hidden = false;
  });
}

function switchAccountView(viewName) {
  if (!["overview", "orders", "profile", "addresses", "wishlist"].includes(viewName)) viewName = "overview";
  history.replaceState(null, "", `#${viewName}`);
  document.querySelectorAll("[data-view]").forEach(view => { view.hidden = view.dataset.view !== viewName; });
  document.querySelectorAll("[data-account-view]").forEach(tab => {
    const selected = tab.dataset.accountView === viewName;
    tab.classList.toggle("active", selected);
    tab.setAttribute("aria-current", selected ? "page" : "false");
  });
}

if (document.body.dataset.customerPage === "account") {
  (async () => {
    switchAccountView(location.hash.slice(1));
    window.addEventListener("hashchange", () => switchAccountView(location.hash.slice(1)));
    let customer;
    try {
      ({ customer } = await apiRequest("/auth/session"));
      if (!customer) {
        location.replace("login.html?next=customer-account.html");
        return;
      }
    } catch {
      location.replace("login.html");
      return;
    }

    document.querySelector("#customer-name-heading").textContent = customer.fullName;
    document.querySelector("#summary-name").textContent = customer.fullName;
    document.querySelector("#summary-email").textContent = customer.email;
    document.querySelector("#summary-phone").textContent = customer.phone;

    const profileForm = document.querySelector("#profile-form");
    profileForm.elements.name.value = customer.fullName;
    profileForm.elements.email.value = customer.email;
    profileForm.elements.phone.value = customer.phone;

    document.querySelectorAll("[data-account-view]").forEach(tab => tab.addEventListener("click", () => switchAccountView(tab.dataset.accountView)));
    document.querySelectorAll("[data-open-view]").forEach(button => button.addEventListener("click", () => switchAccountView(button.dataset.openView)));

    profileForm.addEventListener("submit", async event => {
      event.preventDefault();
      const message = document.querySelector("#profile-message");
      const result = await submitForm(profileForm, message, "Đang lưu…", async () =>
        apiRequest("/customers/me", {
          method: "PATCH",
          body: JSON.stringify({
            fullName: profileForm.elements.name.value.trim(),
            email: profileForm.elements.email.value.trim(),
            phone: profileForm.elements.phone.value.trim()
          })
        })
      );
      if (!result) return;
      customer = result.customer;
      document.querySelector("#customer-name-heading").textContent = customer.fullName;
      document.querySelector("#summary-name").textContent = customer.fullName;
      document.querySelector("#summary-email").textContent = customer.email;
      document.querySelector("#summary-phone").textContent = customer.phone;
      showMessage(message, "Đã cập nhật hồ sơ khách hàng.", "success");
    });

    const addressList = document.querySelector("#customer-address-list");
    const addressForm = document.querySelector("#address-form");
    addressForm.elements.recipientName.value = customer.fullName;
    addressForm.elements.phone.value = customer.phone;
    async function renderAddresses() {
      const { items } = await apiRequest("/customers/me/addresses");
      addressList.replaceChildren();
      if (!items.length) {
        const empty = document.createElement("p");
        empty.className = "customer-address-empty";
        empty.textContent = "Bạn chưa lưu địa chỉ nhận hàng.";
        addressList.append(empty);
        return;
      }
      items.forEach(address => {
        const row = document.createElement("div");
        row.className = "customer-address-item";
        const text = document.createElement("p");
        text.textContent = `${address.recipientName} · ${address.phone} — ${address.address}${address.province ? `, ${address.province}` : ""}${address.isDefault ? " · Mặc định" : ""}`;
        const actions = document.createElement("div");
        actions.className = "customer-address-actions";
        const edit = document.createElement("button");
        edit.type = "button";
        edit.textContent = "Sửa";
        edit.addEventListener("click", () => {
          const editor = document.querySelector("#address-form");
          editor.dataset.editId = address.id;
          editor.elements.recipientName.value = address.recipientName;
          editor.elements.phone.value = address.phone;
          editor.elements.address.value = address.address;
          editor.elements.province.value = address.province || "";
          editor.querySelector('button[type="submit"]').textContent = "Lưu thay đổi ↗";
          document.querySelector("#address-cancel-edit").hidden = false;
          editor.scrollIntoView({ behavior: "smooth", block: "center" });
          editor.elements.address.focus();
        });
        actions.append(edit);
        if (!address.isDefault) {
          const makeDefault = document.createElement("button");
          makeDefault.type = "button";
          makeDefault.textContent = "Đặt mặc định";
          makeDefault.addEventListener("click", async () => {
            try {
              await apiRequest(`/customers/me/addresses/${address.id}/default`, { method: "POST" });
              await renderAddresses();
              showMessage(document.querySelector("#address-message"), "Đã cập nhật địa chỉ mặc định.", "success");
            } catch (error) { showMessage(document.querySelector("#address-message"), error.message); }
          });
          actions.append(makeDefault);
        }
        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "Xóa";
        remove.addEventListener("click", async () => {
          try {
            await apiRequest(`/customers/me/addresses/${address.id}`, { method: "DELETE" });
            if (addressForm.dataset.editId === String(address.id)) document.querySelector("#address-cancel-edit").click();
            await renderAddresses();
          } catch (error) {
            showMessage(document.querySelector("#address-message"), error.message);
          }
        });
        actions.append(remove);
        row.append(text, actions);
        addressList.append(row);
      });
    }

    try { await renderAddresses(); }
    catch (error) { showMessage(document.querySelector("#address-message"), error.message); }

    document.querySelector("#address-cancel-edit").addEventListener("click", () => {
      addressForm.reset();
      addressForm.elements.recipientName.value = customer.fullName;
      addressForm.elements.phone.value = customer.phone;
      delete addressForm.dataset.editId;
      addressForm.querySelector('button[type="submit"]').textContent = "Lưu địa chỉ ↗";
      document.querySelector("#address-cancel-edit").hidden = true;
    });

    document.querySelector("#address-form").addEventListener("submit", async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const message = document.querySelector("#address-message");
      const result = await submitForm(form, message, "Đang lưu…", async () => {
        const editId = form.dataset.editId;
        await apiRequest(editId ? `/customers/me/addresses/${editId}` : "/customers/me/addresses", { method: editId ? "PATCH" : "POST", body: JSON.stringify({ recipientName: form.elements.recipientName.value.trim(), phone: form.elements.phone.value.trim(), address: form.elements.address.value.trim(), province: form.elements.province.value.trim() }) });
        return true;
      });
      if (!result) return;
      form.reset();
      form.elements.recipientName.value = customer.fullName;
      form.elements.phone.value = customer.phone;
      delete form.dataset.editId;
      form.querySelector('button[type="submit"]').textContent = "Lưu địa chỉ ↗";
      document.querySelector("#address-cancel-edit").hidden = true;
      await renderAddresses();
      showMessage(message, "Đã lưu địa chỉ nhận hàng.", "success");
    });

    const wishlistList = document.querySelector("#customer-wishlist-list");
    async function renderWishlist() {
      const { items } = await apiRequest("/customers/me/wishlist");
      wishlistList.replaceChildren();
      if (!items.length) {
        const empty = document.createElement("p");
        empty.className = "customer-address-empty";
        empty.textContent = "Bạn chưa lưu sản phẩm nào. Hãy khám phá bộ sưu tập YM.";
        wishlistList.append(empty);
        return;
      }
      items.forEach(item => {
        const row = document.createElement("article");
        row.className = "customer-wishlist-item";
        const link = document.createElement("a");
        link.href = `product.html?id=${item.id}`;
        const image = document.createElement("img");
        image.src = item.image || "";
        image.alt = item.name;
        const details = document.createElement("span");
        const name = document.createElement("strong");
        name.textContent = item.name;
        const meta = document.createElement("small");
        meta.textContent = item.price == null ? "Xem chi tiết sản phẩm" : `${new Intl.NumberFormat("vi-VN").format(item.price)}₫ · ${item.meta || "Trang sức YM"}`;
        details.append(name, meta);
        link.append(image, details);
        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "Bỏ lưu";
        remove.addEventListener("click", async () => {
          try {
            await apiRequest(`/customers/me/wishlist/${item.id}`, { method: "DELETE" });
            await renderWishlist();
          } catch (error) { showMessage(document.querySelector("#wishlist-message"), error.message); }
        });
        row.append(link, remove);
        wishlistList.append(row);
      });
    }
    try { await renderWishlist(); }
    catch (error) { showMessage(document.querySelector("#wishlist-message"), error.message); }

    try {
      const { items } = await apiRequest("/orders/mine");
      if (items.length) {
        const teaser = document.querySelector(".customer-order-teaser");
        teaser.querySelector("h3").textContent = `Đơn gần nhất: ${items[0].orderCode}`;
        teaser.querySelector("p:not(.eyebrow)").textContent = "Xem trạng thái và chi tiết trong mục Đơn hàng.";
        const list = document.querySelector("#customer-order-list");
        list.replaceChildren();
        const statuses = { PENDING: "Chờ xác nhận", CONFIRMED: "Đã xác nhận", PROCESSING: "Đang chuẩn bị", SHIPPED: "Đang giao", DELIVERED: "Đã giao · chờ bạn xác nhận", COMPLETED: "Hoàn tất", CANCELLED: "Đã hủy", REFUNDED: "Đã hoàn tiền" };
        items.forEach(order => {
          const row = document.createElement("article");
          row.className = "customer-order-row";
          const orderCode = document.createElement("strong");
          orderCode.textContent = order.orderCode;
          const status = document.createElement("span");
          status.textContent = statuses[order.status] || order.status;
          const amount = document.createElement("b");
          amount.textContent = new Intl.NumberFormat("vi-VN").format(order.totalAmount) + "₫";
          const date = document.createElement("small");
          date.textContent = new Date(order.createdAt).toLocaleDateString("vi-VN");
          row.append(orderCode, status, amount, date);
          const details = document.createElement("details");
          details.className = "customer-order-details";
          const summary = document.createElement("summary");
          summary.textContent = "Xem chi tiết";
          const content = document.createElement("div");
          content.className = "customer-order-detail-content";
          details.append(summary, content);
          details.addEventListener("toggle", async () => {
            if (!details.open || details.dataset.loaded === "1") return;
            try {
              const result = await apiRequest(`/orders/mine/${order.id}`);
              const detailOrder = result.order;
              const lines = document.createElement("ul");
              result.items.forEach(item => {
                const line = document.createElement("li");
                if (item.image) { const img = document.createElement("img"); img.src = item.image; img.alt = item.name; img.width = 58; img.height = 58; img.style.objectFit = "cover"; img.style.marginRight = "12px"; line.append(img); }
                line.append(document.createTextNode(`${item.name}${item.variantName ? ` · ${item.variantName}` : ""} × ${item.quantity} — ${new Intl.NumberFormat("vi-VN").format(item.lineTotal)}₫`));
                lines.append(line);
              });
              const address = document.createElement("p");
              address.textContent = `Giao tới: ${detailOrder.address}, ${detailOrder.province}`;
              const total = document.createElement("strong");
              total.textContent = `Tổng thanh toán: ${new Intl.NumberFormat("vi-VN").format(detailOrder.total)}₫`;
              content.append(lines, address, total);
              if (detailOrder.status === "DELIVERED") {
                const note = document.createElement("p"); note.textContent = "Nếu bạn không xác nhận, đơn sẽ tự hoàn tất sau 1 giờ kể từ lúc ghi nhận đã giao.";
                const received = document.createElement("button"); received.type = "button"; received.className = "customer-inline-link"; received.textContent = "Xác nhận đã nhận hàng";
                received.addEventListener("click", async () => { received.disabled = true; try { await apiRequest(`/orders/mine/${order.id}/confirm-received`, { method: "POST" }); location.reload(); } catch (error) { received.disabled = false; showMessage(document.querySelector("#orders-message"), error.message); } });
                content.append(note, received);
              }
              if (detailOrder.status === "PENDING" && detailOrder.paymentStatus === "PENDING" && result.payment?.qrImageDataUrl) {
                const paymentInfo = document.createElement("p");
                paymentInfo.textContent = [result.payment.bankName, result.payment.accountName, result.payment.accountNumber, "Nội dung: " + result.payment.transferContent].join(" · ");
                const qr = document.createElement("img");
                qr.src = result.payment.qrImageDataUrl; qr.alt = "Mã QR chuyển khoản cho đơn " + detailOrder.orderCode; qr.width = 220; qr.style.maxWidth = "100%";
                content.append(paymentInfo, qr);
              }
              if (detailOrder.status === "PENDING" && detailOrder.paymentStatus !== "PAID") {
                const cancel = document.createElement("button");
                cancel.type = "button";
                cancel.className = "customer-inline-link";
                cancel.textContent = "Hủy đơn hàng";
                cancel.addEventListener("click", async () => {
                  if (!window.confirm("Bạn muốn hủy đơn hàng này?")) return;
                  cancel.disabled = true;
                  try {
                    await apiRequest(`/orders/mine/${order.id}/cancel`, { method: "POST" });
                    location.hash = "orders";
                    location.reload();
                  } catch (error) {
                    cancel.disabled = false;
                    showMessage(document.querySelector("#orders-message"), error.message);
                  }
                });
                content.append(cancel);
              }
              details.dataset.loaded = "1";
            } catch (error) {
              content.textContent = error.message;
            }
          });
          row.append(details);
          list.append(row);
        });
        document.querySelector("#customer-order-empty").hidden = true;
        list.hidden = false;
      }
    } catch (error) {
      showMessage(document.querySelector("#profile-message"), error.message);
    }

    document.querySelector("#customer-signout").addEventListener("click", async () => {
      try { await apiRequest("/auth/logout", { method: "POST" }); }
      finally { location.href = "login.html"; }
    });
  })();
}
