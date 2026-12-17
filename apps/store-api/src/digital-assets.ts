import type { Env } from "./index";

const MAX_PDF_BYTES = 50 * 1024 * 1024;

function response(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: {
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

function safeFileName(value: string): string | null {
  const normalized = value.normalize("NFKC").replace(/[^a-zA-Z0-9._ -]/g, "").trim();
  if (!normalized || normalized.length > 160 || !normalized.toLowerCase().endsWith(".pdf")) return null;
  return normalized;
}

export async function handleDigitalAssets(
  request: Request,
  env: Env,
  pathname: string,
  adminEmail: string,
): Promise<Response | null> {
  const match = pathname.match(/^\/api\/v1\/admin\/products\/([0-9a-f-]{36})\/assets$/i);
  if (!match) return null;

  const productId = match[1];

  if (request.method === "GET") {
    const product = await env.DB.prepare(
      "SELECT id, product_type FROM store_products WHERE id = ?"
    ).bind(productId).first<{ id: string; product_type: string }>();
    if (!product) return response({ error: "Product not found." }, 404);
    const assets = await env.DB.prepare(
      "SELECT id, file_name, content_type, file_size_bytes, version_label, is_active, created_at FROM store_digital_assets WHERE product_id = ? ORDER BY created_at DESC"
    ).bind(productId).all();
    return response({ data: assets.results ?? [] });
  }

  if (request.method !== "POST") {
    return response({ error: "Method not allowed." }, 405);
  }

  const product = await env.DB.prepare(
    "SELECT id, product_type FROM store_products WHERE id = ?"
  ).bind(productId).first<{ id: string; product_type: string }>();
  if (!product) return response({ error: "Product not found." }, 404);
  if (product.product_type !== "digital") {
    return response({ error: "Digital files can only be attached to digital products." }, 422);
  }

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_PDF_BYTES) {
    return response({ error: "PDF exceeds the 50 MB upload limit." }, 413);
  }

  const contentType = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (contentType !== "application/pdf") {
    return response({ error: "Only PDF files are accepted in this upload workflow." }, 415);
  }

  let suppliedName = request.headers.get("x-file-name") ?? "study-edition.pdf";
  try { suppliedName = decodeURIComponent(suppliedName); } catch {
    return response({ error: "The PDF filename is malformed." }, 400);
  }
  const fileName = safeFileName(suppliedName);
  if (!fileName) return response({ error: "Provide a valid PDF filename using the X-File-Name header." }, 400);

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength === 0) return response({ error: "The uploaded file is empty." }, 400);
  if (bytes.byteLength > MAX_PDF_BYTES) return response({ error: "PDF exceeds the 50 MB upload limit." }, 413);
  const signature = new TextDecoder().decode(bytes.subarray(0, 5));
  if (signature !== "%PDF-") return response({ error: "The file does not have a valid PDF signature." }, 415);

  const assetId = crypto.randomUUID();
  const objectKey = "digital-products/" + productId + "/" + assetId + ".pdf";
  const versionLabel = new Date().toISOString().replace(/[:.]/g, "-");

  try {
    await env.PRIVATE_ASSETS.put(objectKey, bytes, {
      httpMetadata: { contentType: "application/pdf", cacheControl: "private, no-store" },
      customMetadata: {
        productId,
        assetId,
        originalFileName: fileName,
        uploadedBy: adminEmail,
      },
    });

    await env.DB.batch([
      env.DB.prepare(
        "UPDATE store_digital_assets SET is_active = 0 WHERE product_id = ? AND is_active = 1"
      ).bind(productId),
      env.DB.prepare(
        "INSERT INTO store_digital_assets (id, product_id, r2_object_key, file_name, content_type, file_size_bytes, version_label, is_active) VALUES (?, ?, ?, ?, 'application/pdf', ?, ?, 1)"
      ).bind(assetId, productId, objectKey, fileName, bytes.byteLength, versionLabel),
      env.DB.prepare(
        "UPDATE store_book_editions SET digital_asset_id = ?, updated_at = CURRENT_TIMESTAMP WHERE product_id = ?"
      ).bind(assetId, productId),
      env.DB.prepare(
        "INSERT INTO store_admin_audit_logs (id, admin_subject, action, resource_type, resource_id, metadata_json) VALUES (?, ?, 'digital_asset_uploaded', 'digital_asset', ?, ?)"
      ).bind(crypto.randomUUID(), adminEmail, assetId, JSON.stringify({
        productId,
        fileName,
        fileSizeBytes: bytes.byteLength,
        versionLabel,
      })),
    ]);
  } catch {
    await env.PRIVATE_ASSETS.delete(objectKey).catch(() => undefined);
    return response({ error: "The file could not be saved to the private asset store." }, 500);
  }

  return response({
    data: {
      id: assetId,
      productId,
      fileName,
      contentType: "application/pdf",
      fileSizeBytes: bytes.byteLength,
      versionLabel,
      status: "stored_privately",
    },
  }, 201);
}
