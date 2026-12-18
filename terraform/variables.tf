variable "cloud_id" {
  type        = string
  description = "Yandex Cloud ID"
}

variable "folder_id" {
  type        = string
  description = "Yandex Cloud folder ID"
}

variable "zone" {
  type        = string
  description = "Availability zone"
  default     = "ru-central1-a"
}

variable "project_name" {
  type        = string
  description = "Project name prefix"
  default     = "social-advocate"
}

variable "ssh_public_key_path" {
  type        = string
  description = "Path to an OpenSSH public key"
}

variable "ssh_allowed_cidr" {
  type        = string
  description = "Trusted CIDR allowed to SSH to the VM"
}

variable "app_image_family" {
  type        = string
  description = "Ubuntu image family"
  default     = "ubuntu-2404-lts"
}

variable "app_artifact_bucket" {
  type        = string
  description = "Globally unique Object Storage bucket name for public frontend artifacts"
}

variable "storage_access_key" {
  type        = string
  description = "Object Storage access key (provide securely outside Git; TF_VAR_storage_access_key)"
  sensitive   = true
}

variable "storage_secret_key" {
  type        = string
  description = "Object Storage secret key (provide securely outside Git; TF_VAR_storage_secret_key)"
  sensitive   = true
}

variable "app_domain" {
  type        = string
  description = "Optional application domain"
  default     = ""
}

variable "object_storage_frontend" {
  type        = string
  description = "Serve generated Object Storage HTML on application root (1=yes, 0=no)"
  default     = "1"
}

variable "function_runtime" {
  type        = string
  description = "Cloud Function runtime"
  default     = "nodejs18"
}
