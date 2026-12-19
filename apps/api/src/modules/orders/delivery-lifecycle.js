async function completeDeliveredOrders(pool, now = new Date()) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [orders] = await connection.execute(
      `SELECT id FROM orders WHERE source_channel = 'WEB' AND status = 'DELIVERED'
       AND delivered_at <= DATE_SUB(?, INTERVAL 1 HOUR)
       ORDER BY delivered_at, id LIMIT 50 FOR UPDATE SKIP LOCKED`, [now]
    );
    for (const order of orders) {
      await connection.execute(
        "UPDATE orders SET status = 'COMPLETED', completed_at = ?, completion_source = 'AUTO' WHERE id = ? AND status = 'DELIVERED'",
        [now, order.id]
      );
      await connection.execute(
        "INSERT INTO order_status_history (order_id, previous_status, new_status, note) VALUES (?, 'DELIVERED', 'COMPLETED', 'Tự hoàn thành sau 1 giờ kể từ khi giao hàng')",
        [order.id]
      );
    }
    await connection.commit();
    return orders.length;
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

async function confirmReceivedOrder(pool, selector) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const query = selector.customerId
      ? "SELECT id, status FROM orders WHERE id = ? AND customer_id = ? AND source_channel = 'WEB' FOR UPDATE"
      : "SELECT id, status FROM orders WHERE order_code = ? AND REPLACE(recipient_phone, ' ', '') = ? AND source_channel = 'WEB' FOR UPDATE";
    const params = selector.customerId ? [selector.orderId, selector.customerId] : [selector.code, selector.phone];
    const [[order]] = await connection.execute(query, params);
    if (!order) { await connection.rollback(); return { error: 'ORDER_NOT_FOUND' }; }
    if (order.status !== 'DELIVERED') { await connection.rollback(); return { error: 'ORDER_NOT_DELIVERED' }; }
    await connection.execute(
      "UPDATE orders SET status = 'COMPLETED', completed_at = UTC_TIMESTAMP(), completion_source = 'CUSTOMER' WHERE id = ?", [order.id]
    );
    await connection.execute(
      "INSERT INTO order_status_history (order_id, previous_status, new_status, note) VALUES (?, 'DELIVERED', 'COMPLETED', 'Khách xác nhận đã nhận hàng')", [order.id]
    );
    await connection.commit();
    return { ok: true, status: 'COMPLETED' };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

module.exports = { completeDeliveredOrders, confirmReceivedOrder };
