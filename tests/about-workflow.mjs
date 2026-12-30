// Run from backend/ with a freshly migrated, isolated hemt_csr_check_* schema.
// Start the local backend on 3011 with the same schema and HEMT_LOCAL_UPLOADS=1.
// Set CHECK_FRONTEND=1 to exercise the Next proxy on 3012 (BACKEND_URL=http://127.0.0.1:3011).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { unlink } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import PDFDocument from "pdfkit";
import sharp from "sharp";

const url = new URL(process.env.DATABASE_URL);
const schema = url.searchParams.get("schema");
assert(["localhost","127.0.0.1"].includes(url.hostname) && /^hemt_csr_check_[a-z0-9]+$/.test(schema));
assert.equal(process.env.HEMT_LOCAL_UPLOADS,"1");
const db = new PrismaClient();
const front = process.env.CHECK_FRONTEND === "1";
const origin = front ? "http://127.0.0.1:3012" : "http://127.0.0.1:3011";
const token = randomUUID(), mail = token+"@example.test";
const files = new Set(), admins = [], media = [], people = [], partners = [], resources = [];
let cookie = "";
const paths = { team:"/admin/team", partners:"/admin/csr-partners", docs:"/admin/resources", inbox:"/admin/csr-enquiries" };
async function call(path,method="GET",data,status=200,session="") {
  const headers = {};
  if (session) headers.cookie = session;
  let body = data;
  if (body && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(data);
  }
  const res = await fetch(origin+"/api"+path,{method,headers,body,redirect:"error"});
  if (res.status!==status) {
    const message = (await res.json().catch(()=>null))?.error || "Check server logs";
    throw Error(method+" "+path+" expected "+status+" got "+res.status+" "+message);
  }
  return res;
}
async function admin(path,method="GET",data,status=200) {
  return (await call(path,method,data,status,cookie)).json();
}
async function pub(section) { return (await call("/public/"+section)).json(); }
async function createAccount(role) {
  const email = role.toLowerCase()+"-"+mail, password = randomUUID();
  const account = await db.adminUser.create({data:{name:"Local QA",email,role,passwordHash:await bcrypt.hash(password,10)}});
  admins.push(account.id);
  const res = await call("/admin/login","POST",{email,password});
  const session = res.headers.get("set-cookie")?.split(";")[0];
  assert(session);
  return session;
}
function makePdf(label) {
  return new Promise((resolve,reject)=>{
    const pdf = new PDFDocument(), parts=[];
    pdf.on("data",part=>parts.push(part)).on("end",()=>resolve(Buffer.concat(parts))).on("error",reject);
    pdf.text(label); pdf.addPage().text("Page two"); pdf.end();
  });
}
async function upload(purpose,bytes) {
  const form = new FormData(), pdf = purpose==="document";
  form.set("file",new Blob([bytes],{type:pdf?"application/pdf":"image/png"}),pdf?"test.pdf":"test.png");
  form.set("purpose",purpose);
  const {media:item} = await admin("/admin/media/upload-public","POST",form,201);
  const key = item.secureUrl;
  if (pdf) {
    assert.match(key,/^local:documents\/[a-f0-9-]{36}\.pdf$/);
    files.add("private/"+key.slice(6));
  } else {
    assert.match(key,/^\/uploads\/hemt-public-\d+-[a-f0-9]+\.webp$/);
    files.add("public"+key);
    media.push(item.id);
    const image = await fetch(origin+key);
    assert.equal(image.status,200);
    const meta = await sharp(Buffer.from(await image.arrayBuffer())).metadata();
    assert(meta.format==="webp" && meta.width<=({logo:512,thumbnail:640,profile:1000})[purpose]);
  }
  return key;
}
async function download(res,expected) {
  assert.match(res.headers.get("content-disposition"),/^attachment/);
  assert.equal(res.headers.get("content-type"),"application/pdf");
  assert(Buffer.from(await res.arrayBuffer()).equals(expected));
}
const before = await db.$queryRaw`SELECT current_schema() AS name`;
assert.equal(before[0].name,schema);
const saved = await db.siteSetting.findUnique({where:{key:"aboutShowcase"}});
let edited=false;
try {
  assert.equal(await db.adminUser.count(),0,"Use an isolated test schema with no users");
  cookie = await createAccount("ADMIN");
  const editor = await createAccount("CONTENT_MANAGER");
  await call(paths.inbox,"GET",null,401);
  await call(paths.inbox,"GET",null,403,editor);
  await call("/public/csr-enquiries","GET",null,404);
  const {showcase} = await admin("/admin/content");
  const heading="Local test "+token;
  await admin("/admin/content","PATCH",{showcase:{...showcase,heading}});
  edited=true;
  assert.equal((await pub("about")).heading,heading);
  assert.equal(await db.page.count(),0);
  console.log("PASS  Login, role restrictions, standalone About save, public refresh");

  const first = await makePdf("First"), second = await makePdf("Replaced");
  const img = await sharp({create:{width:1440,height:880,channels:3,background:"#2277aa"}}).png().toBuffer();
  const replacement = await sharp(img).negate().png().toBuffer();
  const doc = {title:"Local file",slug:token,type:"NGO_DOCUMENT",category:"Registration",excerpt:"Document",
    sortOrder:1,featuredImage:await upload("thumbnail",img),documentUrl:await upload("document",first),publishStatus:"DRAFT"};
  const {id} = await admin(paths.docs,"POST",doc,201);
  resources.push(id);
  const file = "/documents/"+id, record = paths.docs+"/"+id;
  await call(file,"GET",null,404);
  assert(!(await pub("documents")).some(d=>d.id===id));
  await call(record+"/download","GET",null,401);
  await download(await call(record+"/download","GET",null,200,cookie),first);
  doc.publishStatus="PUBLISHED";
  await admin(record,"PUT",doc);
  await download(await call(file+"?download=1"),first);
  const page = await call(file+"?page=2");
  assert.equal(page.headers.get("x-page-count"),"2");
  assert.equal(page.headers.get("content-type"),"image/webp");
  await call(file+"?page=3","GET",null,404);
  assert.equal((await call(file+"?thumbnail=1")).headers.get("content-type"),"image/webp");
  doc.documentUrl=await upload("document",second);
  doc.title="Updated file";
  await admin(record,"PUT",doc);
  const listing = (await pub("documents")).find(d=>d.id===id);
  assert.equal(listing.title,doc.title);
  if (front) assert((await (await fetch(origin+"/about")).text()).includes(doc.title));
  assert.equal(listing.documentUrl,"/api"+file);
  assert(!JSON.stringify(await pub("resources")).includes("local:"));
  await download(await call(file+"?download=1"),second);
  doc.publishStatus="DRAFT";
  await admin(record,"PUT",doc);
  await call(file+"?page=2","GET",null,404);
  if (front) assert(!(await (await fetch(origin+"/about")).text()).includes(doc.title));
  assert(!(await pub("documents")).some(d=>d.id===id));
  await admin(record,"DELETE");
  assert(!(await admin(paths.docs)).some(d=>d.id===id));
  console.log("PASS  Document and thumbnail uploads, draft privacy, edits, two-page previews, replacement, exact downloads, unpublish, delete");

  const member={name:"Local QA",role:"Tester",description:"Introduction",group:"TEAM",imageUrl:await upload("profile",img),
    publishStatus:"PUBLISHED",sortOrder:9,featured:false,socialLinks:["https://example.org/profile"]};
  for (const sortOrder of [9,2]) people.push((await admin(paths.team,"POST",{...member,sortOrder},201)).id);
  assert.equal((await pub("team"))[0].id,people[1]);
  const person=paths.team+"/"+people[0];
  await admin(person,"PUT",{...member,socialLinks:["broken"]},400);
  const updated={...member,featured:true,role:"New role",description:"Updated",imageUrl:await upload("profile",replacement)};
  await admin(person,"PUT",updated);
  const featured=(await pub("team"))[0];
  for (const k of ["role","description","featured","imageUrl"]) assert.equal(featured[k],updated[k]);
  if (front) {
    const page=await (await fetch(origin+"/about")).text();
    assert(page.includes(heading));
    assert(!page.includes(updated.role) && !page.includes(showcase.csrTitle));
    assert.equal(page.match(/id="documents"/g)?.length,1);
    assert(page.includes("Official documents") && !page.includes('href="/about/documents"'));
    const teamPage=await (await fetch(origin+"/about/our-team")).text();
    assert(teamPage.includes(updated.role) && teamPage.includes(showcase.genZHeading));
    assert(!teamPage.includes('id="documents"'));
    assert.equal(teamPage.match(/id="impactful-gen-z"/g)?.length,1);
    assert(!teamPage.includes("#impactful-gen-z") && !page.includes("#impactful-gen-z"));
    console.log("PASS  Official documents on About, Gen Z on Our Team, no duplicate links");
  }
  await admin(person,"PUT",{...updated,publishStatus:"DRAFT"});
  assert.deepEqual((await pub("team")).map(m=>m.id),[people[1]]);
  for (const id of people) await admin(paths.team+"/"+id,"DELETE");
  assert.equal((await pub("team")).length,0);
  const genZ={...member,group:"GEN_Z",role:""};
  const genZList=()=>pub("team?group=GEN_Z");
  assert.equal((await genZList()).length,0);
  const youth=(await admin(paths.team,"POST",genZ,201)).id;
  people.push(youth);
  assert.deepEqual((await genZList()).map(m=>m.id),[youth]);
  assert.equal((await pub("team")).length,0);
  assert.equal((await pub("team?group=BOARD")).length,0);
  await admin(paths.team+"/"+youth,"PUT",{...genZ,publishStatus:"DRAFT"});
  assert.equal((await genZList()).length,0);
  await admin(paths.team+"/"+youth,"DELETE");
  console.log("PASS  Impactful Gen Z group, optional role, publication, separate listings and cache refresh");
  console.log("PASS  Team upload, replace, links, ordering, featured priority, title, bio, visibility, delete");

  function enquiry(overrides={},bytes=first) {
    const form=new FormData();
    const info={company:token,website:"https://example.org",contact:"Local QA",designation:"Tester",email:mail,
      phone:"1234567890",budget:"",area:"Education",message:"Testing the intake form.",consent:"yes",fax:"",...overrides};
    for(const [k,v] of Object.entries(info)) form.set(k,v);
    form.set("proposal",new Blob([bytes],{type:"application/pdf"}),"proposal.pdf");
    return form;
  }
  const send=(payload,status)=>call("/csr-enquiries","POST",payload,status);
  for(const changes of [{consent:""},{phone:"123"},{website:"broken"},{email:"broken"},{fax:"spam"}]) await send(enquiry(changes),400);
  await send(enquiry({},Buffer.from("%PDF-1.7\ninvalid\n%%EOF")),400);
  await send(enquiry({},Buffer.alloc(10*1024*1024+1)),400);
  const replies=await Promise.all([send(enquiry(),201),send(enquiry(),201)]);
  for(const r of replies) assert.deepEqual(await r.json(),{received:true});
  const entries=await admin(paths.inbox+"?status=NEW&company="+token);
  assert.equal(entries.items.length,1);
  assert(entries.items[0].createdAt);
  const detail=paths.inbox+"/"+entries.items[0].id;
  const item=await admin(detail);
  assert.equal(item.email,mail);
  assert(item.hasProposal && item.consentAt && !item.proposalKey);
  await call(detail+"?proposal=1","GET",null,401);
  await call(detail+"?proposal=1","GET",null,403,editor);
  await download(await call(detail+"?proposal=1","GET",null,200,cookie),first);
  const notes="Private QA notes "+token;
  for(const status of ["CONTACTED","IN_DISCUSSION","REJECTED","APPROVED"]) {
    await admin(detail,"PATCH",{status,notes});
    assert.equal((await admin(detail)).status,status);
  }
  assert.equal((await admin(detail)).notes,notes);
  assert.equal((await admin(paths.inbox+"?status=NEW")).items.length,0);
  assert.equal((await pub("csr-partners")).length,0);
  console.log("PASS  CSR validation, spam, duplicate protection, consent, inbox filters, private proposal, notes, statuses, approval without publishing");

  const partner={name:"Local QA",logoUrl:await upload("logo",img),websiteUrl:"https://example.org",description:"QA",
    areas:["Education"],project:"Test",impact:"Local check",featured:true,sortOrder:2,active:false};
  const partnerId=(await admin(paths.partners,"POST",partner,201)).id;
  partners.push(partnerId);
  assert.equal((await pub("csr-partners")).length,0);
  const route=paths.partners+"/"+partnerId;
  partner.logoUrl=await upload("logo",replacement);
  await admin(route,"PUT",{...partner,active:true});
  const live=await pub("csr-partners");
  assert.equal(live[0].logoUrl,partner.logoUrl);
  assert(live[0].featured && !JSON.stringify(live).includes(token));
  assert.equal((await pub("supporters")).length,0);
  await admin(route,"PUT",partner);
  assert.equal((await pub("csr-partners")).length,0);
  await admin(route,"DELETE");
  assert.equal((await admin(paths.partners)).length,0);
  console.log("PASS  CSR partner draft, logo replacement, publish, privacy, supporter separation, unpublish, delete");
} finally {
  await db.adminUser.deleteMany({where:{id:{in:admins}}});
  const rows=await db.csrEnquiry.findMany({where:{email:mail}});
  for(const row of rows) if(/^local:proposals\/[a-f0-9-]{36}\.pdf$/.test(row.proposalKey)) files.add("private/"+row.proposalKey.slice(6));
  await db.csrEnquiry.deleteMany({where:{email:mail}});
  for(const [table,ids] of [[db.resource,resources],[db.teamMember,people],[db.partner,partners],[db.media,media]]) {
    await table.deleteMany({where:{id:{in:ids}}});
  }
  if(edited) {
    if(saved) await db.siteSetting.update({where:{key:saved.key},data:{value:saved.value}});
    else await db.siteSetting.deleteMany({where:{key:"aboutShowcase"}});
  }
  await db.$disconnect();
  for(const file of files) await unlink(file);
  console.log("Removed temporary data, test accounts and generated uploads.");
}
