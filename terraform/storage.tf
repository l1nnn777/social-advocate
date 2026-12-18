resource "yandex_storage_bucket" "frontend" {
  bucket     = var.app_artifact_bucket
  access_key = var.storage_access_key
  secret_key = var.storage_secret_key

  anonymous_access_flags {
    read = true
    list = false
  }
}

resource "yandex_storage_object" "frontend_index" {
  bucket       = yandex_storage_bucket.frontend.bucket
  key          = "index.html"
  source       = "${path.module}/../deploy/index.cloud.html"
  access_key   = var.storage_access_key
  secret_key   = var.storage_secret_key
  content_type = "text/html; charset=utf-8"
  source_hash  = filemd5("${path.module}/../deploy/index.cloud.html")
}

resource "yandex_storage_object" "frontend_css" {
  bucket       = yandex_storage_bucket.frontend.bucket
  key          = "site.css"
  source       = "${path.module}/../deploy/site.css"
  access_key   = var.storage_access_key
  secret_key   = var.storage_secret_key
  content_type = "text/css; charset=utf-8"
  source_hash  = filemd5("${path.module}/../deploy/site.css")
}

variable "storage_access_key" {
  type        = string
  description = "Service account access key for Object Storage"
  sensitive   = true
}

variable "storage_secret_key" {
  type        = string
  description = "Service account secret key for Object Storage"
  sensitive   = true
}
