require('dotenv').config({ path: process.env.ENV_FILE || require('node:path').resolve(__dirname, '../../../.env') });
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { pool } = require('../src/db/pool');
const base = process.env.TEST_API_URL || 'http://127.0.0.1:3000';
const suffix = crypto.randomBytes(5).toString('hex');
const password = 'Test-' + crypto.randomBytes(16).toString('hex');
const email = `data-test-${suffix}@example.test`;
const ids = {};
async function request(path, method='GET', body, cookie) {
  const response = await fetch(base + path, { method, headers: { origin:'http://localhost:4174', ...(body?{'content-type':'application/json'}:{}), ...(cookie?{cookie}:{}) }, body:body?JSON.stringify(body):undefined });
  return { status:response.status, data:await response.json(), cookie:response.headers.get('set-cookie')?.split(';')[0] };
}
function check(result, status, label) { if(result.status!==status) throw new Error(label+': '+result.status+' '+JSON.stringify(result.data)); }
async function main() {
  const hash=await bcrypt.hash(password,12);
  const [a]=await pool.execute("INSERT INTO admin_users (full_name,email,password_hash,role) VALUES ('Data Test',?,?,'OWNER')",[email,hash]);ids.admin=a.insertId;
  const [c]=await pool.execute("INSERT INTO customers (full_name,email,phone,password_hash) VALUES ('Data Customer',?,'0900000099',?)",[email,hash]);ids.customer=c.insertId;
  const [[variant]]=await pool.execute("SELECT id,stock_quantity AS stock FROM product_variants WHERE status='ACTIVE' AND stock_quantity-reserved_quantity>0 ORDER BY id LIMIT 1"); ids.variant=variant.id; ids.stock=Number(variant.stock);
  const login=await request('/api/admin/login','POST',{email,password});check(login,200,'login');const cookie=login.cookie;
  check(await request('/api/admin/dashboard','GET',null,cookie),200,'dashboard');console.log('PASS dashboard from database');
  check(await request('/api/admin/orders','GET',null,cookie),200,'orders list');
  check(await request('/api/admin/customers','GET',null,cookie),200,'customer list');
  let r=await request(`/api/admin/customers/${ids.customer}/status`,'PATCH',{status:'SUSPENDED'},cookie);check(r,200,'suspend customer');console.log('PASS customer status');
  r=await request('/api/admin/promotions','POST',{name:'Data Test',code:'T'+suffix.toUpperCase(),description:'Test only',discountType:'PERCENT',discountValue:5,channel:'WEB',isActive:false},cookie);check(r,201,'create promotion');ids.promo=r.data.promotion.id;
  check(await request('/api/admin/promotions','GET',null,cookie),200,'list promotion');
  check(await request(`/api/admin/promotions/${ids.promo}`,'PUT',{name:'Data Test Updated',code:'T'+suffix.toUpperCase(),description:'Test only',discountType:'FIXED',discountValue:10000,channel:'BOTH',isActive:true},cookie),200,'update promotion');
  check(await request(`/api/admin/promotions/${ids.promo}`,'DELETE',null,cookie),200,'disable promotion');console.log('PASS promotion CRUD');
  check(await request(`/api/admin/inventory/${ids.variant}/adjust`,'POST',{quantityDelta:1,reason:'Data test'},cookie),200,'adjust inventory');
  const [[stock]]=await pool.execute('SELECT stock_quantity AS stock FROM product_variants WHERE id=?',[ids.variant]);if(Number(stock.stock)!==ids.stock+1)throw new Error('stock not changed');
  check(await request('/api/admin/inventory/movements','GET',null,cookie),200,'inventory movements');console.log('PASS inventory adjustment and history');
  r=await request('/api/admin/staff','POST',{fullName:'Data Staff',email:`staff-${email}`,password,role:'STAFF'},cookie);check(r,201,'create staff');ids.staff=r.data.staff.id;
  check(await request('/api/admin/staff','GET',null,cookie),200,'list staff');
  check(await request(`/api/admin/staff/${ids.staff}`,'PATCH',{role:'STAFF',status:'DISABLED'},cookie),200,'disable staff');console.log('PASS staff management');
}
main().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{
  try {
    if(ids.variant)await pool.execute('UPDATE product_variants SET stock_quantity=? WHERE id=?',[ids.stock,ids.variant]);
    if(ids.variant)await pool.execute("DELETE FROM inventory_movements WHERE variant_id=? AND reason='Data test' AND changed_by_admin_id=?",[ids.variant,ids.admin]);
    if(ids.promo)await pool.execute('DELETE FROM promotions WHERE id=?',[ids.promo]);
    if(ids.customer)await pool.execute('DELETE FROM customers WHERE id=?',[ids.customer]);
    if(ids.staff)await pool.execute('DELETE FROM admin_users WHERE id=?',[ids.staff]);
    if(ids.admin)await pool.execute('DELETE FROM admin_users WHERE id=?',[ids.admin]);
  } finally { await pool.end(); }
});
