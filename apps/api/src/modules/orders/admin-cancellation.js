// Lock the order before inventory changes so concurrent cancellation or shipping
// cannot release stock twice.
async function cancelAdminOrder(pool, { id, adminId, actorName, actorRole, reason }) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[order]] = await connection.execute(
      'SELECT status, source_channel AS sourceChannel, payment_status AS paymentStatus, inventory_reserved AS inventoryReserved, inventory_deducted AS inventoryDeducted FROM orders WHERE id = ? FOR UPDATE', [id]);
    if (!order) { await connection.rollback(); return { error: 'ORDER_NOT_FOUND' }; }
    const webCancelable = order.sourceChannel === 'WEB' && ['PENDING', 'CONFIRMED', 'PROCESSING'].includes(order.status);
    const storeCancelable = order.sourceChannel === 'STORE' && ['PENDING', 'CONFIRMED'].includes(order.status);
    if ((!webCancelable && !storeCancelable) || ['PAID', 'REFUNDED'].includes(order.paymentStatus)) {
      await connection.rollback(); return { error: 'ORDER_CANNOT_BE_CANCELLED' };
    }
    const [items] = await connection.execute('SELECT variant_id AS variantId, quantity FROM order_items WHERE order_id = ? ORDER BY variant_id FOR UPDATE', [id]);
    for (const item of items) {
      if (!item.variantId) continue;
      if (order.inventoryReserved) {
        const [result] = await connection.execute('UPDATE product_variants SET reserved_quantity = reserved_quantity - ? WHERE id = ? AND reserved_quantity >= ?', [item.quantity, item.variantId, item.quantity]);
        if (!result.affectedRows) throw new Error('Inventory reservation mismatch');
      }
      if (order.inventoryDeducted) {
        await connection.execute('UPDATE product_variants SET stock_quantity = stock_quantity + ? WHERE id = ?', [item.quantity, item.variantId]);
      }
    }
    await connection.execute("UPDATE orders SET status = 'CANCELLED', inventory_reserved = FALSE, inventory_deducted = FALSE, payment_status = IF(payment_status = 'UNPAID', 'UNPAID', 'FAILED') WHERE id = ?", [id]);
    await connection.execute("UPDATE payments SET status = 'FAILED' WHERE order_id = ? AND status = 'PENDING'", [id]);
    await connection.execute("INSERT INTO order_status_history (order_id, changed_by_admin_id, actor_name_snapshot, actor_role_snapshot, previous_status, new_status, note) VALUES (?, ?, ?, ?, ?, 'CANCELLED', ?)", [id, adminId, actorName, actorRole, order.status, 'Hủy đơn: ' + reason]);
    await connection.commit();
    return { ok: true };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
}
module.exports = { cancelAdminOrder };
