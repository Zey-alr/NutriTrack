import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.resolve(__dirname, process.env.DATABASE_PATH || 'data/nutritrack.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS goals (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, calories REAL NOT NULL DEFAULT 2000, protein REAL NOT NULL DEFAULT 160, carbs REAL NOT NULL DEFAULT 250, fat REAL NOT NULL DEFAULT 70);
CREATE TABLE IF NOT EXISTS food_logs (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, date TEXT NOT NULL, meal TEXT NOT NULL, food_name TEXT NOT NULL, grams REAL NOT NULL, calories REAL NOT NULL, protein REAL NOT NULL, carbs REAL NOT NULL, fat REAL NOT NULL, fdc_id TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_logs_user_date ON food_logs(user_id,date);
CREATE TABLE IF NOT EXISTS weights (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, date TEXT NOT NULL, kg REAL NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id,date));
CREATE TABLE IF NOT EXISTS favorites (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, fdc_id TEXT NOT NULL, name TEXT NOT NULL, calories REAL NOT NULL, protein REAL NOT NULL, carbs REAL NOT NULL, fat REAL NOT NULL, UNIQUE(user_id,fdc_id));
`);
const app = express();
app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.CLIENT_ORIGIN ? process.env.CLIENT_ORIGIN.split(',') : true }));
app.use(express.json({ limit: '64kb' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 50, standardHeaders: 'draft-7', legacyHeaders: false }));
const secret = process.env.JWT_SECRET || 'dev-only-change-this-secret-before-deploying';
if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) throw new Error('Set JWT_SECRET for production');
const sendError = (res, code, message) => res.status(code).json({ error: message });
const positive = (v, max = 100000) => Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) <= max;
const nonnegative = (v, max = 100000) => Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= max;
const validDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d+'T12:00:00Z')) && new Date(d+'T12:00:00Z').toISOString().slice(0,10) === d;
const meals = ['Breakfast','Lunch','Dinner','Snack'];
const publicUser = u => ({ id: u.id, name: u.name, email: u.email });
function auth(req,res,next) { const token = (req.headers.authorization || '').replace(/^Bearer\s+/i,''); try { const payload=jwt.verify(token,secret); req.userId=payload.id; next(); } catch { sendError(res,401,'Please log in again.'); } }
const tokenFor = id => jwt.sign({ id }, secret, { expiresIn: '7d' });

app.post('/api/auth/register',(req,res)=>{
 const {name,email,password}=req.body||{};
 if(typeof name!=='string'||name.trim().length<2||name.length>80||typeof email!=='string'||!/^\S+@\S+\.\S+$/.test(email)||email.length>200||typeof password!=='string'||password.length<8) return sendError(res,400,'Enter a name, valid email, and password of at least 8 characters.');
 try { const create=db.transaction(()=>{ const r=db.prepare('INSERT INTO users(name,email,password_hash) VALUES(?,?,?)').run(name.trim(),email.trim().toLowerCase(),bcrypt.hashSync(password,12)); db.prepare('INSERT INTO goals(user_id) VALUES(?)').run(r.lastInsertRowid); return db.prepare('SELECT id,name,email FROM users WHERE id=?').get(r.lastInsertRowid); }); const user=create(); res.status(201).json({user,token:tokenFor(user.id)}); } catch(e) { if(e.code==='SQLITE_CONSTRAINT_UNIQUE') return sendError(res,409,'Email already registered.'); throw e; }
});
app.post('/api/auth/login',(req,res)=>{
 const {email,password}=req.body||{}; const u=typeof email==='string'?db.prepare('SELECT * FROM users WHERE email=?').get(email.trim().toLowerCase()):null;
 if(!u||typeof password!=='string'||!bcrypt.compareSync(password,u.password_hash)) return sendError(res,401,'Incorrect email or password.');
 res.json({user:publicUser(u),token:tokenFor(u.id)});
});
app.get('/api/me',auth,(req,res)=>res.json(db.prepare('SELECT id,name,email FROM users WHERE id=?').get(req.userId)));
app.get('/api/goals',auth,(req,res)=>res.json(db.prepare('SELECT calories,protein,carbs,fat FROM goals WHERE user_id=?').get(req.userId)));
app.put('/api/goals',auth,(req,res)=>{const {calories,protein,carbs,fat}=req.body||{};if(![calories,protein,carbs,fat].every(v=>positive(v,10000)))return sendError(res,400,'All goals must be positive numbers.');db.prepare('UPDATE goals SET calories=?,protein=?,carbs=?,fat=? WHERE user_id=?').run(calories,protein,carbs,fat,req.userId);res.json(db.prepare('SELECT calories,protein,carbs,fat FROM goals WHERE user_id=?').get(req.userId));});
app.get('/api/logs',auth,(req,res)=>{const date=req.query.date;if(!validDate(date))return sendError(res,400,'Use a valid date (YYYY-MM-DD).');res.json(db.prepare('SELECT * FROM food_logs WHERE user_id=? AND date=? ORDER BY CASE meal WHEN \'Breakfast\' THEN 1 WHEN \'Lunch\' THEN 2 WHEN \'Dinner\' THEN 3 ELSE 4 END, id').all(req.userId,date));});
app.get('/api/history',auth,(req,res)=>{res.json(db.prepare('SELECT date,ROUND(SUM(calories),1) AS calories,ROUND(SUM(protein),1) AS protein,ROUND(SUM(carbs),1) AS carbs,ROUND(SUM(fat),1) AS fat,COUNT(*) AS items FROM food_logs WHERE user_id=? GROUP BY date ORDER BY date DESC LIMIT 90').all(req.userId));});
function checkLog(body){const {date,meal,food_name,grams,calories,protein,carbs,fat}=body||{};return validDate(date)&&meals.includes(meal)&&typeof food_name==='string'&&food_name.trim().length>0&&food_name.length<=160&&positive(grams,10000)&&[calories,protein,carbs,fat].every(v=>nonnegative(v,100000));}
app.post('/api/logs',auth,(req,res)=>{if(!checkLog(req.body))return sendError(res,400,'Invalid food entry.');const b=req.body;const r=db.prepare('INSERT INTO food_logs(user_id,date,meal,food_name,grams,calories,protein,carbs,fat,fdc_id) VALUES(?,?,?,?,?,?,?,?,?,?)').run(req.userId,b.date,b.meal,b.food_name.trim(),b.grams,b.calories,b.protein,b.carbs,b.fat,b.fdc_id?String(b.fdc_id):null);res.status(201).json(db.prepare('SELECT * FROM food_logs WHERE id=?').get(r.lastInsertRowid));});
app.put('/api/logs/:id',auth,(req,res)=>{if(!checkLog(req.body))return sendError(res,400,'Invalid food entry.');const b=req.body;const r=db.prepare('UPDATE food_logs SET date=?,meal=?,food_name=?,grams=?,calories=?,protein=?,carbs=?,fat=? WHERE id=? AND user_id=?').run(b.date,b.meal,b.food_name.trim(),b.grams,b.calories,b.protein,b.carbs,b.fat,req.params.id,req.userId);if(!r.changes)return sendError(res,404,'Food entry not found.');res.json(db.prepare('SELECT * FROM food_logs WHERE id=?').get(req.params.id));});
app.delete('/api/logs/:id',auth,(req,res)=>{const r=db.prepare('DELETE FROM food_logs WHERE id=? AND user_id=?').run(req.params.id,req.userId);if(!r.changes)return sendError(res,404,'Food entry not found.');res.status(204).end();});
app.get('/api/weights',auth,(req,res)=>res.json(db.prepare('SELECT id,date,kg FROM weights WHERE user_id=? ORDER BY date ASC').all(req.userId)));
app.post('/api/weights',auth,(req,res)=>{const {date,kg}=req.body||{};if(!validDate(date)||!positive(kg,500))return sendError(res,400,'Enter a valid date and weight in kilograms.');db.prepare('INSERT INTO weights(user_id,date,kg) VALUES(?,?,?) ON CONFLICT(user_id,date) DO UPDATE SET kg=excluded.kg').run(req.userId,date,kg);res.status(201).json(db.prepare('SELECT id,date,kg FROM weights WHERE user_id=? AND date=?').get(req.userId,date));});
app.delete('/api/weights/:id',auth,(req,res)=>{const r=db.prepare('DELETE FROM weights WHERE id=? AND user_id=?').run(req.params.id,req.userId);if(!r.changes)return sendError(res,404,'Weight entry not found.');res.status(204).end();});
app.get('/api/favorites',auth,(req,res)=>res.json(db.prepare('SELECT * FROM favorites WHERE user_id=? ORDER BY id DESC').all(req.userId)));
app.post('/api/favorites',auth,(req,res)=>{const b=req.body||{};if(!b.fdc_id||typeof b.name!=='string'||!b.name.trim()||![b.calories,b.protein,b.carbs,b.fat].every(v=>nonnegative(v)))return sendError(res,400,'Invalid favorite.');db.prepare('INSERT INTO favorites(user_id,fdc_id,name,calories,protein,carbs,fat) VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id,fdc_id) DO UPDATE SET name=excluded.name,calories=excluded.calories,protein=excluded.protein,carbs=excluded.carbs,fat=excluded.fat').run(req.userId,String(b.fdc_id),b.name,b.calories,b.protein,b.carbs,b.fat);res.status(201).json({ok:true});});
app.delete('/api/favorites/:id',auth,(req,res)=>{db.prepare('DELETE FROM favorites WHERE id=? AND user_id=?').run(req.params.id,req.userId);res.status(204).end();});

// USDA FoodData Central: proxy from backend so the API key stays private.
const nutrientIds = {calories:[1008,2047,2048],protein:[1003],carbs:[1005],fat:[1004]};
function extractNutrients(food){const n=food.foodNutrients||[];const get=(ids)=>{for(const id of ids){const item=n.find(v=>Number(v.nutrientId??v.nutrient?.id)===id);if(item)return Number(item.value??item.amount??0);}return 0;};return {fdc_id:String(food.fdcId),name:food.description||'Unknown food',calories:get(nutrientIds.calories),protein:get(nutrientIds.protein),carbs:get(nutrientIds.carbs),fat:get(nutrientIds.fat)};}
app.get('/api/foods/search',auth,async(req,res)=>{const q=String(req.query.q||'').trim();if(q.length<2||q.length>100)return sendError(res,400,'Search must be 2–100 characters.');try{const url=new URL('https://api.nal.usda.gov/fdc/v1/foods/search');url.searchParams.set('api_key',process.env.USDA_API_KEY||'DEMO_KEY');const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:q,pageSize:20,dataType:['Foundation','SR Legacy','Survey (FNDDS)','Branded']}),signal:AbortSignal.timeout(12000)});if(!response.ok)throw new Error(`USDA returned ${response.status}`);const data=await response.json();res.json((data.foods||[]).map(extractNutrients));}catch(e){console.error('USDA:',e.message);sendError(res,502,'Food search is temporarily unavailable. Check the USDA API key or try again.');}});
app.get('/api/health',(_req,res)=>res.json({status:'ok'}));
const dist=path.resolve(__dirname,'../client/dist');
if(fs.existsSync(dist)){app.use(express.static(dist));app.get('*',(req,res)=>{if(req.path.startsWith('/api/'))return sendError(res,404,'API endpoint not found.');res.sendFile(path.join(dist,'index.html'));});}
app.use((err,req,res,next)=>{console.error(err);sendError(res,500,'An unexpected server error occurred.');});
const port=Number(process.env.PORT)||4000;app.listen(port,()=>console.log(`NutriTrack API listening on http://localhost:${port}`));
