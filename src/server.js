const express=require('express');
const helmet=require('helmet');
const cors=require('cors');
const morgan=require('morgan');
const jwt=require('jsonwebtoken');
const bcrypt=require('bcryptjs');
const Database=require('better-sqlite3');
const {z}=require('zod');
const domain=require('./domain');
const fs=require('fs'); const path=require('path'); const crypto=require('crypto');

const app=express();
const PORT=process.env.PORT||4000;
const SECRET=process.env.JWT_SECRET||'dev-only-change-this-secret-before-deployment';
const dbFile=process.env.DB_FILE||path.join(__dirname,'../data/enterprisex.db');
fs.mkdirSync(path.dirname(dbFile),{recursive:true});
const db=new Database(dbFile);
db.pragma('journal_mode = WAL'); db.pragma('foreign_keys = ON');
app.use(helmet({contentSecurityPolicy:false})); app.use(cors()); app.use(express.json({limit:'1mb'})); app.use(morgan('dev'));
app.use(express.static(path.join(__dirname,'../public')));
db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'sales', active INTEGER NOT NULL DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS vendors(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT, phone TEXT, address TEXT, tax_id TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, sku TEXT UNIQUE NOT NULL, name TEXT NOT NULL, category TEXT, unit_price REAL NOT NULL DEFAULT 0, cost_price REAL NOT NULL DEFAULT 0, stock REAL NOT NULL DEFAULT 0, reorder_level REAL NOT NULL DEFAULT 5, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS purchase_orders(id INTEGER PRIMARY KEY, po_number TEXT UNIQUE NOT NULL, vendor_id INTEGER REFERENCES vendors(id), status TEXT NOT NULL DEFAULT 'draft', total REAL NOT NULL DEFAULT 0, notes TEXT, created_by INTEGER REFERENCES users(id), created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS purchase_items(id INTEGER PRIMARY KEY, po_id INTEGER REFERENCES purchase_orders(id) ON DELETE CASCADE, product_id INTEGER REFERENCES products(id), quantity REAL NOT NULL, unit_cost REAL NOT NULL, received REAL NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sales_orders(id INTEGER PRIMARY KEY, so_number TEXT UNIQUE NOT NULL, customer TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft', total REAL NOT NULL DEFAULT 0, created_by INTEGER REFERENCES users(id), created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sales_items(id INTEGER PRIMARY KEY, so_id INTEGER REFERENCES sales_orders(id) ON DELETE CASCADE, product_id INTEGER REFERENCES products(id), quantity REAL NOT NULL, unit_price REAL NOT NULL);
CREATE TABLE IF NOT EXISTS goods_receipts(id INTEGER PRIMARY KEY, receipt_no TEXT UNIQUE NOT NULL, po_id INTEGER REFERENCES purchase_orders(id), received_by INTEGER REFERENCES users(id), created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS invoices(id INTEGER PRIMARY KEY, invoice_no TEXT UNIQUE NOT NULL, type TEXT NOT NULL, reference_id INTEGER, party TEXT NOT NULL, amount REAL NOT NULL, status TEXT NOT NULL DEFAULT 'unpaid', due_date TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY, invoice_id INTEGER REFERENCES invoices(id), amount REAL NOT NULL, method TEXT NOT NULL, reference TEXT, created_by INTEGER REFERENCES users(id), created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS journal_entries(id INTEGER PRIMARY KEY, entry_no TEXT UNIQUE NOT NULL, description TEXT NOT NULL, debit REAL NOT NULL, credit REAL NOT NULL, reference TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS audit_logs(id INTEGER PRIMARY KEY, user_id INTEGER, action TEXT NOT NULL, entity TEXT NOT NULL, entity_id INTEGER, details TEXT, ip TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS approvals(id INTEGER PRIMARY KEY, entity TEXT NOT NULL, entity_id INTEGER NOT NULL, requested_by INTEGER REFERENCES users(id), status TEXT NOT NULL DEFAULT 'pending', decision_by INTEGER REFERENCES users(id), comment TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
`);
// Always ensure the demo administrator exists, even when a Sales account
// was registered before the first server start. Existing passwords are preserved.
const adminExists=db.prepare('SELECT id FROM users WHERE email=?').get('admin@enterprisex.local');
if(!adminExists){
 const hash=bcrypt.hashSync('Admin@123',10);
 db.prepare('INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,?)').run('System Administrator','admin@enterprisex.local',hash,'admin');
}
// Seed sample records independently of user creation so a prior registration
// cannot prevent the initial vendor and product catalogue from being created.
if(db.prepare('SELECT COUNT(*) n FROM vendors').get().n===0){
 db.prepare('INSERT INTO vendors(name,email,phone,address) VALUES(?,?,?,?)').run('Northstar Supplies','sales@northstar.test','9876543210','Delhi, India');
}
if(db.prepare('SELECT COUNT(*) n FROM products').get().n===0){
 const p=db.prepare('INSERT INTO products(sku,name,category,unit_price,cost_price,stock,reorder_level) VALUES(?,?,?,?,?,?,?)');
 p.run('SKU-1001','Laptop Pro 14','Electronics',78000,65000,18,5);
 p.run('SKU-1002','Wireless Mouse','Accessories',1200,650,42,10);
 p.run('SKU-1003','Office Chair','Furniture',8500,6100,9,4);
 p.run('SKU-1004','USB-C Hub','Accessories',2800,1750,3,8);
}
const audit=(req,action,entity,id,details={})=>db.prepare('INSERT INTO audit_logs(user_id,action,entity,entity_id,details,ip) VALUES(?,?,?,?,?,?)').run(req.user?.id,action,entity,id,JSON.stringify(details),req.ip);
const tokenFor=u=>jwt.sign({id:u.id,email:u.email,role:u.role,name:u.name},SECRET,{expiresIn:'8h'});
function auth(req,res,next){const h=req.headers.authorization||'';const token=h.startsWith('Bearer ')?h.slice(7):null;if(!token)return res.status(401).json({error:'Authentication required'});try{req.user=jwt.verify(token,SECRET);next()}catch{return res.status(401).json({error:'Session expired. Please sign in again.'})}}
// Demo workspace mode: every authenticated account can use every ERP module. Authentication is still required.
const roles=(...allowed)=>(req,res,next)=>next();
const wrap=fn=>(req,res)=>{try{fn(req,res)}catch(e){console.error(e);res.status(e.status||400).json({error:e.message||'Request failed'})}};
const positive=z.number().positive();
app.get('/api/health',(req,res)=>res.json({status:'ok',service:'EnterpriseX API',time:new Date().toISOString()}));
app.post('/api/auth/register',wrap((req,res)=>{
 const s=z.object({name:z.string().min(2).max(80),email:z.string().email(),password:z.string().min(8),role:z.literal('sales').optional()}).parse(req.body);
 if(db.prepare('SELECT id FROM users WHERE email=?').get(s.email.toLowerCase()))return res.status(409).json({error:'Email already registered'});
 const r=db.prepare('INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,?)').run(s.name,s.email.toLowerCase(),bcrypt.hashSync(s.password,10),'sales');
 const u=db.prepare('SELECT id,name,email,role FROM users WHERE id=?').get(r.lastInsertRowid);res.status(201).json({token:tokenFor(u),user:u});
}));
app.post('/api/auth/login',wrap((req,res)=>{
 const s=z.object({email:z.string().email(),password:z.string().min(1)}).parse(req.body);
 const u=db.prepare('SELECT * FROM users WHERE email=? AND active=1').get(s.email.toLowerCase());
 if(!u||!bcrypt.compareSync(s.password,u.password_hash))return res.status(401).json({error:'Invalid email or password'});
 const safe={id:u.id,name:u.name,email:u.email,role:u.role};res.json({token:tokenFor(safe),user:safe});
}));
app.get('/api/auth/me',auth,(req,res)=>res.json({user:db.prepare('SELECT id,name,email,role FROM users WHERE id=?').get(req.user.id)}));
app.post('/api/auth/logout',auth,(req,res)=>res.json({message:'Signed out. Remove the local session token.'}));
app.use('/api',auth);
app.get('/api/dashboard',wrap((req,res)=>{
 const scalar=q=>db.prepare(q).get().n;
 res.json({metrics:{products:scalar('SELECT COUNT(*) n FROM products'),stockValue:db.prepare('SELECT ROUND(SUM(stock*cost_price),2) n FROM products').get().n||0,lowStock:scalar('SELECT COUNT(*) n FROM products WHERE stock<=reorder_level'),vendors:scalar('SELECT COUNT(*) n FROM vendors'),openPO:scalar("SELECT COUNT(*) n FROM purchase_orders WHERE status IN ('draft','pending','approved')"),sales:db.prepare("SELECT COALESCE(SUM(total),0) n FROM sales_orders WHERE status!='cancelled'").get().n,unpaid:db.prepare("SELECT COALESCE(SUM(amount),0) n FROM invoices WHERE status!='paid'").get().n},recent:db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 8').all(),low:db.prepare('SELECT * FROM products WHERE stock<=reorder_level ORDER BY stock ASC LIMIT 6').all()});
}));
app.get('/api/users',roles('admin','manager'),(req,res)=>res.json(db.prepare('SELECT id,name,email,role,active,created_at FROM users ORDER BY id DESC').all()));
app.get('/api/vendors',(req,res)=>res.json(db.prepare('SELECT * FROM vendors ORDER BY id DESC').all()));
app.post('/api/vendors',roles('admin','procurement','manager'),wrap((req,res)=>{
 const s=z.object({name:z.string().min(2),email:z.string().email().optional().or(z.literal('')),phone:z.string().optional(),address:z.string().optional(),tax_id:z.string().optional()}).parse(req.body);
 const r=db.prepare('INSERT INTO vendors(name,email,phone,address,tax_id) VALUES(?,?,?,?,?)').run(s.name,s.email||null,s.phone||null,s.address||null,s.tax_id||null);audit(req,'CREATE','vendor',r.lastInsertRowid,s);res.status(201).json(db.prepare('SELECT * FROM vendors WHERE id=?').get(r.lastInsertRowid));
}));
app.put('/api/vendors/:id',roles('admin','procurement','manager'),wrap((req,res)=>{
 const s=z.object({name:z.string().min(2),email:z.string().optional(),phone:z.string().optional(),address:z.string().optional(),tax_id:z.string().optional()}).parse(req.body);
 const r=db.prepare('UPDATE vendors SET name=?,email=?,phone=?,address=?,tax_id=? WHERE id=?').run(s.name,s.email||null,s.phone||null,s.address||null,s.tax_id||null,req.params.id);if(!r.changes)return res.status(404).json({error:'Vendor not found'});audit(req,'UPDATE','vendor',+req.params.id,s);res.json({message:'Vendor updated'});
}));
app.get('/api/products',(req,res)=>res.json(db.prepare('SELECT * FROM products ORDER BY id DESC').all()));
app.post('/api/products',roles('admin','warehouse','manager'),wrap((req,res)=>{
 const s=z.object({sku:z.string().min(2),name:z.string().min(2),category:z.string().optional(),unit_price:z.number().nonnegative(),cost_price:z.number().nonnegative(),stock:z.number().nonnegative().default(0),reorder_level:z.number().nonnegative().default(5)}).parse(req.body);
 const r=db.prepare('INSERT INTO products(sku,name,category,unit_price,cost_price,stock,reorder_level) VALUES(?,?,?,?,?,?,?)').run(s.sku,s.name,s.category||'',s.unit_price,s.cost_price,s.stock,s.reorder_level);audit(req,'CREATE','product',r.lastInsertRowid,s);res.status(201).json(db.prepare('SELECT * FROM products WHERE id=?').get(r.lastInsertRowid));
}));
app.put('/api/products/:id',roles('admin','warehouse','manager'),wrap((req,res)=>{
 const s=z.object({sku:z.string().min(2),name:z.string().min(2),category:z.string().optional(),unit_price:z.number().nonnegative(),cost_price:z.number().nonnegative(),stock:z.number().nonnegative(),reorder_level:z.number().nonnegative()}).parse(req.body);
 const r=db.prepare('UPDATE products SET sku=?,name=?,category=?,unit_price=?,cost_price=?,stock=?,reorder_level=? WHERE id=?').run(s.sku,s.name,s.category||'',s.unit_price,s.cost_price,s.stock,s.reorder_level,req.params.id);if(!r.changes)return res.status(404).json({error:'Product not found'});audit(req,'UPDATE','product',+req.params.id,s);res.json({message:'Product updated'});
}));
app.get('/api/purchase-orders',(req,res)=>res.json(db.prepare(`SELECT po.*,v.name vendor_name FROM purchase_orders po LEFT JOIN vendors v ON v.id=po.vendor_id ORDER BY po.id DESC`).all()));
app.post('/api/purchase-orders',roles('admin','procurement','manager'),wrap((req,res)=>{
 const s=z.object({vendor_id:z.number().int().positive(),notes:z.string().optional(),items:z.array(z.object({product_id:z.number().int().positive(),quantity:positive,unit_cost:z.number().nonnegative()})).min(1)}).parse(req.body);
 if(!db.prepare('SELECT id FROM vendors WHERE id=?').get(s.vendor_id))return res.status(404).json({error:'Vendor not found'});
 const total=s.items.reduce((a,i)=>a+i.quantity*i.unit_cost,0), poNo='PO-'+Date.now();
 const create=db.transaction(()=>{const id=db.prepare('INSERT INTO purchase_orders(po_number,vendor_id,total,notes,created_by) VALUES(?,?,?,?,?)').run(poNo,s.vendor_id,total,s.notes||'',req.user.id).lastInsertRowid;const ins=db.prepare('INSERT INTO purchase_items(po_id,product_id,quantity,unit_cost) VALUES(?,?,?,?)');s.items.forEach(i=>{if(!db.prepare('SELECT id FROM products WHERE id=?').get(i.product_id))throw Error('Invalid product');ins.run(id,i.product_id,i.quantity,i.unit_cost)});return id});
 const id=create();audit(req,'CREATE','purchase_order',id,{poNo,total});res.status(201).json({id,po_number:poNo,total,status:'draft'});
}));
app.post('/api/purchase-orders/:id/submit',roles('admin','procurement','manager'),wrap((req,res)=>{
 const po=db.prepare('SELECT * FROM purchase_orders WHERE id=?').get(req.params.id);if(!po)return res.status(404).json({error:'Purchase order not found'});if(po.status!=='draft')return res.status(409).json({error:'Only draft orders can be submitted'});
 db.prepare("UPDATE purchase_orders SET status='pending' WHERE id=?").run(po.id);const a=db.prepare("INSERT INTO approvals(entity,entity_id,requested_by) VALUES('purchase_order',?,?)").run(po.id,req.user.id);audit(req,'SUBMIT','purchase_order',po.id);res.json({message:'Purchase order submitted for approval',approval_id:a.lastInsertRowid});
}));
app.get('/api/approvals',roles('admin','manager','finance'),(req,res)=>res.json(db.prepare(`SELECT a.*,u.name requester FROM approvals a LEFT JOIN users u ON u.id=a.requested_by ORDER BY a.id DESC`).all()));
app.post('/api/approvals/:id/decision',roles('admin','manager','finance'),wrap((req,res)=>{
 const s=z.object({decision:z.enum(['approved','rejected']),comment:z.string().optional()}).parse(req.body);
 const a=db.prepare('SELECT * FROM approvals WHERE id=?').get(req.params.id);if(!a)return res.status(404).json({error:'Approval not found'});if(a.status!=='pending')return res.status(409).json({error:'Approval already decided'});
 const tx=db.transaction(()=>{db.prepare('UPDATE approvals SET status=?,decision_by=?,comment=? WHERE id=?').run(s.decision,req.user.id,s.comment||'',a.id);if(a.entity==='purchase_order')db.prepare('UPDATE purchase_orders SET status=? WHERE id=?').run(s.decision,a.entity_id);});tx();audit(req,s.decision.toUpperCase(),'approval',a.id);res.json({message:`Request ${s.decision}`});
}));
app.post('/api/goods-receipts',roles('admin','warehouse','manager'),wrap((req,res)=>{
 const s=z.object({po_id:z.number().int().positive(),items:z.array(z.object({product_id:z.number().int().positive(),quantity:positive})).min(1)}).parse(req.body);
 const po=db.prepare('SELECT * FROM purchase_orders WHERE id=?').get(s.po_id);if(!po||po.status!=='approved')return res.status(409).json({error:'Goods can only be received against an approved purchase order'});
 const tx=db.transaction(()=>{const receipt='GR-'+Date.now();const rid=db.prepare('INSERT INTO goods_receipts(receipt_no,po_id,received_by) VALUES(?,?,?)').run(receipt,po.id,req.user.id).lastInsertRowid;for(const i of s.items){const line=db.prepare('SELECT * FROM purchase_items WHERE po_id=? AND product_id=?').get(po.id,i.product_id);if(!line)throw Error('Product is not part of this purchase order');domain.assertReceiptWithinOrdered(line.quantity,line.received,i.quantity);db.prepare('UPDATE purchase_items SET received=received+? WHERE id=?').run(i.quantity,line.id);db.prepare('UPDATE products SET stock=stock+? WHERE id=?').run(i.quantity,i.product_id)}const remaining=db.prepare('SELECT COUNT(*) n FROM purchase_items WHERE po_id=? AND received<quantity').get(po.id).n;if(!remaining)db.prepare("UPDATE purchase_orders SET status='received' WHERE id=?").run(po.id);return {rid,receipt}});const result=tx();audit(req,'RECEIVE','goods_receipt',result.rid,result);res.status(201).json(result);
}));
app.get('/api/sales-orders',(req,res)=>res.json(db.prepare('SELECT * FROM sales_orders ORDER BY id DESC').all()));
app.post('/api/sales-orders',roles('admin','sales','manager'),wrap((req,res)=>{
 const s=z.object({customer:z.string().min(2),items:z.array(z.object({product_id:z.number().int().positive(),quantity:positive})).min(1)}).parse(req.body);
 const tx=db.transaction(()=>{let total=0;const lines=[];for(const i of s.items){const p=db.prepare('SELECT * FROM products WHERE id=?').get(i.product_id);if(!p)throw Error('Product not found');domain.assertStockAvailable(p.stock,i.quantity,p.name);total+=p.unit_price*i.quantity;lines.push({...i,unit_price:p.unit_price})}const no='SO-'+Date.now();const id=db.prepare("INSERT INTO sales_orders(so_number,customer,total,status,created_by) VALUES(?,?,?,'confirmed',?)").run(no,s.customer,total,req.user.id).lastInsertRowid;const ins=db.prepare('INSERT INTO sales_items(so_id,product_id,quantity,unit_price) VALUES(?,?,?,?)');for(const l of lines){ins.run(id,l.product_id,l.quantity,l.unit_price);db.prepare('UPDATE products SET stock=stock-? WHERE id=?').run(l.quantity,l.product_id)}const inv='INV-'+Date.now();db.prepare("INSERT INTO invoices(invoice_no,type,reference_id,party,amount,due_date) VALUES(?,'sales',?,?,?,date('now','+30 day'))").run(inv,id,s.customer,total);return {id,no,total,invoice:inv}});const out=tx();audit(req,'CREATE','sales_order',out.id,out);res.status(201).json(out);
}));
app.get('/api/invoices',(req,res)=>res.json(db.prepare('SELECT * FROM invoices ORDER BY id DESC').all()));
app.post('/api/payments',roles('admin','finance','manager'),wrap((req,res)=>{
 const s=z.object({invoice_id:z.number().int().positive(),amount:positive,method:z.enum(['cash','bank_transfer','card','upi']),reference:z.string().optional()}).parse(req.body);
 const inv=db.prepare('SELECT * FROM invoices WHERE id=?').get(s.invoice_id);if(!inv)return res.status(404).json({error:'Invoice not found'});
 const paid=db.prepare('SELECT COALESCE(SUM(amount),0) n FROM payments WHERE invoice_id=?').get(inv.id).n;try{domain.assertPaymentWithinBalance(inv.amount,paid,s.amount)}catch(e){return res.status(409).json({error:e.message})}
 const tx=db.transaction(()=>{const id=db.prepare('INSERT INTO payments(invoice_id,amount,method,reference,created_by) VALUES(?,?,?,?,?)').run(inv.id,s.amount,s.method,s.reference||'',req.user.id).lastInsertRowid;const newPaid=paid+s.amount;if(newPaid>=inv.amount)db.prepare("UPDATE invoices SET status='paid' WHERE id=?").run(inv.id);return id});const id=tx();audit(req,'RECORD','payment',id,s);res.status(201).json({id,message:'Payment recorded'});
}));
app.get('/api/journals',roles('admin','finance','manager'),(req,res)=>res.json(db.prepare('SELECT * FROM journal_entries ORDER BY id DESC').all()));
app.post('/api/journals',roles('admin','finance','manager'),wrap((req,res)=>{
 const s=z.object({description:z.string().min(3),debit:z.number().nonnegative(),credit:z.number().nonnegative(),reference:z.string().optional()}).parse(req.body);
 try{domain.validateBalancedJournal(s.debit,s.credit)}catch(e){return res.status(400).json({error:e.message})}
 const no='JE-'+Date.now();const id=db.prepare('INSERT INTO journal_entries(entry_no,description,debit,credit,reference) VALUES(?,?,?,?,?)').run(no,s.description,s.debit,s.credit,s.reference||'').lastInsertRowid;audit(req,'POST','journal',id,s);res.status(201).json({id,entry_no:no});
}));
app.get('/api/reports/summary',roles('admin','finance','manager'),(req,res)=>{
 const products=db.prepare('SELECT COUNT(*) count,COALESCE(SUM(stock*cost_price),0) inventory_value FROM products').get();
 const sales=db.prepare("SELECT COUNT(*) orders,COALESCE(SUM(total),0) revenue FROM sales_orders WHERE status!='cancelled'").get();
 const purchases=db.prepare("SELECT COUNT(*) orders,COALESCE(SUM(total),0) spend FROM purchase_orders WHERE status!='cancelled'").get();
 const invoices=db.prepare("SELECT COUNT(*) count,COALESCE(SUM(CASE WHEN status!='paid' THEN amount ELSE 0 END),0) outstanding FROM invoices").get();
 res.json({products,sales,purchases,invoices});
});
app.get('/api/audit',roles('admin','manager','finance'),(req,res)=>res.json(db.prepare('SELECT a.*,u.name user_name FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 200').all()));
app.use('/api',(req,res)=>res.status(404).json({error:'API endpoint not found'}));
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'../public/index.html')));
app.listen(PORT,()=>console.log(`EnterpriseX running at http://localhost:${PORT}`));
