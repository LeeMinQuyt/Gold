// All browser API requests stay on the current website origin.
window.YM_API_BASE_URL = "/api";
window.YMApi = Object.freeze({
  async request(path, options = {}) {
    if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) {
      throw new Error("Đường dẫn API không hợp lệ.");
    }
    let response;
    try {
      response = await fetch("/api" + path, {
        ...options,
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", ...(options.headers || {}) }
      });
    } catch {
      throw new Error("Không kết nối được máy chủ YM. Vui lòng thử lại.");
    }
    const result = await response.json().catch(() => ({}));
    if (response.status === 429) throw new Error("Bạn đã thử quá nhiều lần. Vui lòng chờ ít phút rồi thử lại.");
    if (!response.ok) throw new Error(result.error?.message || "Có lỗi xảy ra. Vui lòng thử lại.");
    return result;
  }
});
