import type { Env } from "./index";
const out=(data:unknown,status=200)=>Response.json(data,{status,headers:{"cache-control":"no-store","x-content-type-options":"nosniff"}});
const text=(v:unknown,n:number)=>typeof v==="string"&&v.trim()&&v.trim().length<=n?v.trim():null;
export async function handleBookAdmin(req:Request,env:Env,path:string,admin:string):Promise<Response|null>{
 if(path==="/api/v1/admin/books"&&req.method==="POST"){
  let b:any;try{b=await req.json()}catch{return out({error:"Invalid book details."},400)}
  const title=text(b.title,160),slug=text(b.slug,100),cat=text(b.categoryId,80),sku=text(b.sku,80),lang=b.languageCode,price=b.pricePaise;
  if(!title||!slug||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||!cat||!sku||!["en","hi"].includes(lang)||!Number.isSafeInteger(price)||price<1)return out({error:"Complete all required fields with a valid slug, language, SKU and price."},400);
  const category=await env.DB.prepare("SELECT id FROM store_categories WHERE id=? AND is_active=1").bind(cat).first();if(!category)return out({error:"Choose an active category."},400);
  const product=crypto.randomUUID(),variant=crypto.randomUUID(),book=crypto.randomUUID(),edition=crypto.randomUUID();
  try{await env.DB.batch([
   env.DB.prepare("INSERT INTO store_products(id,category_id,slug,title,short_description,description_markdown,product_type,brand_owner,brand_name,status,currency) VALUES(?,?,?,?,?,?,'digital','defense_sutra','Defense Sutra','draft','INR')").bind(product,cat,slug,title,String(b.summary||"").slice(0,320),String(b.description||"").slice(0,20000)),
   env.DB.prepare("INSERT INTO store_product_variants(id,product_id,sku,title,price_minor,currency,is_active) VALUES(?,?,?,'Digital edition',?,'INR',1)").bind(variant,product,sku,price),
   env.DB.prepare("INSERT INTO store_books(id,slug,title,summary,contents_markdown,status) VALUES(?,?,?,?,?,'draft')").bind(book,slug,title,String(b.summary||"").slice(0,320),String(b.description||"").slice(0,20000)),
   env.DB.prepare("INSERT INTO store_book_editions(id,book_id,language_code,product_id,status) VALUES(?,?,?,?,'draft')").bind(edition,book,lang,product),
   env.DB.prepare("INSERT INTO store_admin_audit_logs(id,admin_subject,action,resource_type,resource_id,metadata_json) VALUES(?,?,'book_draft_created','book',?,?)").bind(crypto.randomUUID(),admin,book,JSON.stringify({product,edition}))
  ]);return out({data:{bookId:book,editionId:edition,productId:product,title,slug,status:"draft"}},201)}catch{return out({error:"Could not create draft. Check that the slug and SKU are unique."},409)}
 }
 const upload=path.match(/^\/api\/v1\/admin\/books\/([0-9a-f-]{36})\/editions\/([0-9a-f-]{36})\/previews\/([1-3])$/i);
 if(upload&&req.method==="POST"){
  const [,book,edition,order]=upload;const e=await env.DB.prepare("SELECT id FROM store_book_editions WHERE id=? AND book_id=?").bind(edition,book).first();if(!e)return out({error:"Edition not found."},404);
  const type=(req.headers.get("content-type")||"").split(";")[0].toLowerCase();if(!["image/jpeg","image/png","image/webp"].includes(type))return out({error:"Use JPG, PNG or WebP."},415);
  const bytes=new Uint8Array(await req.arrayBuffer());if(!bytes.length||bytes.length>5*1024*1024)return out({error:"Each thumbnail must be under 5 MB."},413);
  const sig:Record<string,number[]>={"image/jpeg":[255,216,255],"image/png":[137,80,78,71],"image/webp":[82,73,70,70]};if(!sig[type].every((v,i)=>bytes[i]===bytes[i]))return out({error:"Invalid image file."},415);
  const id=crypto.randomUUID(),key="book-previews/"+book+"/"+edition+"/"+id,ext=type==="image/jpeg"?"jpg":type==="image/png"?"png":"webp";
  try{await env.PRIVATE_ASSETS.put(key,bytes,{httpMetadata:{contentType:type,cacheControl:"public,max-age=3600"},customMetadata:{book,edition,admin}});await env.DB.batch([
   env.DB.prepare("DELETE FROM store_book_previews WHERE book_edition_id=? AND preview_order=?").bind(edition,Number(order)),
   env.DB.prepare("INSERT INTO store_book_previews(id,book_edition_id,preview_order,r2_object_key,file_name,content_type) VALUES(?,?,?,?,?,?)").bind(id,edition,Number(order),key,"preview-"+order+"."+ext,type)
  ]);return out({data:{id,order:Number(order)}},201)}catch{await env.PRIVATE_ASSETS.delete(key).catch(()=>{});return out({error:"Thumbnail storage failed."},500)}
 }
 const publish=path.match(/^\/api\/v1\/admin\/books\/([0-9a-f-]{36})\/publish$/);
 if(publish&&req.method==="POST"){
  const e=await env.DB.prepare("SELECT id,product_id,digital_asset_id FROM store_book_editions WHERE book_id=? LIMIT 1").bind(publish[1]).first<any>();if(!e)return out({error:"Edition not found."},404);
  const pdf=await env.DB.prepare("SELECT id FROM store_digital_assets WHERE id=? AND product_id=? AND is_active=1").bind(e.digital_asset_id,e.product_id).first();if(!pdf)return out({error:"Upload the PDF before publishing."},409);
  const thumbs=await env.DB.prepare("SELECT COUNT(*) n FROM store_book_previews WHERE book_edition_id=?").bind(e.id).first<any>();if(!thumbs||thumbs.n<2)return out({error:"Upload at least two thumbnails before publishing."},409);
  try{await env.DB.batch([
   env.DB.prepare("UPDATE store_books SET status='published',published_at=COALESCE(published_at,CURRENT_TIMESTAMP),updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(publish[1]),
   env.DB.prepare("UPDATE store_book_editions SET status='published',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(e.id),
   env.DB.prepare("UPDATE store_products SET status='published',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(e.product_id),
   env.DB.prepare("INSERT INTO store_admin_audit_logs(id,admin_subject,action,resource_type,resource_id) VALUES(?,?,'book_published','book',?)").bind(crypto.randomUUID(),admin,publish[1])
  ]);return out({data:{status:"published"}})}catch{return out({error:"Could not publish the book."},500)}
 }
 const preview=path.match(/^\/api\/v1\/store\/books\/([a-z0-9-]+)\/previews\/([1-3])$/);
 if(preview&&req.method==="GET"){
  const row=await env.DB.prepare("SELECT pv.r2_object_key,pv.content_type FROM store_book_previews pv JOIN store_book_editions e ON e.id=pv.book_edition_id JOIN store_books b ON b.id=e.book_id WHERE b.slug=? AND b.status='published' AND e.status='published' AND pv.preview_order=?").bind(preview[1],Number(preview[2])).first<any>();if(!row)return out({error:"Preview not found."},404);
  const obj=await env.PRIVATE_ASSETS.get(row.r2_object_key);return obj?new Response(obj.body,{headers:{"content-type":row.content_type,"cache-control":"public,max-age=3600","x-content-type-options":"nosniff"}}):out({error:"Preview not found."},404)
 }
 return null;
}