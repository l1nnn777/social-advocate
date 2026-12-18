output "subnet_id" {
  value = yandex_vpc_subnet.app.id
}

output "app_private_ip" {
  value = yandex_compute_instance.app.network_interface[0].ip_address
}

output "load_balancer_address" {
  value = try(yandex_alb_load_balancer.app.listener[0].endpoint[0].address[0].external_ipv4_address[0].address, null)
}

output "app_ssh_address" {
  value = yandex_compute_instance.app.network_interface[0].nat_ip_address
}

output "frontend_bucket" {
  value = yandex_storage_bucket.frontend.bucket
}

output "frontend_css_url" {
  value = "https://${yandex_storage_bucket.frontend.bucket}.storage.yandexcloud.net/site.css"
}

output "frontend_index_url" {
  value = "https://${yandex_storage_bucket.frontend.bucket}.storage.yandexcloud.net/index.html"
}

output "function_id" {
  value = yandex_function.request_event.id
}
