data "yandex_compute_image" "ubuntu" {
  family    = var.app_image_family
  folder_id = "standard-images"
}

resource "yandex_compute_instance" "app" {
  name        = "${var.project_name}-app"
  zone        = var.zone
  platform_id               = "standard-v3"
  service_account_id        = yandex_iam_service_account.app_invoker.id
  allow_stopping_for_update = true

  resources {
    cores         = 2
    memory        = 4
    core_fraction = 100
  }

  boot_disk {
    initialize_params {
      image_id = data.yandex_compute_image.ubuntu.id
      size     = 10
      type     = "network-ssd"
    }
  }

  network_interface {
    subnet_id          = yandex_vpc_subnet.app.id
    security_group_ids = [yandex_vpc_security_group.app.id]
    nat                = true
  }

  metadata = {
    user-data = templatefile("${path.module}/cloud-init.yaml.tftpl", {
      ssh_public_key            = trimspace(file(pathexpand(var.ssh_public_key_path)))
      request_event_function_id = yandex_function.request_event.id
      object_storage_frontend   = var.object_storage_frontend
    })
  }
}

resource "yandex_alb_backend_group" "app" {
  name = "${var.project_name}-backend"

  http_backend {
    name             = "app-http"
    port             = 3000
    target_group_ids = [yandex_alb_target_group.app.id]

    healthcheck {
      timeout          = "5s"
      interval         = "10s"
      healthy_threshold   = 2
      unhealthy_threshold = 3

      http_healthcheck {
        path = "/health"
      }
    }
  }
}

resource "yandex_alb_target_group" "app" {
  name = "${var.project_name}-alb-targets"

  target {
    subnet_id = yandex_vpc_subnet.app.id
    ip_address = yandex_compute_instance.app.network_interface[0].ip_address
  }
}

resource "yandex_alb_http_router" "app" {
  name = "${var.project_name}-router"
}

resource "yandex_alb_virtual_host" "app" {
  name           = "${var.project_name}-host"
  http_router_id = yandex_alb_http_router.app.id
  route {
    name = "default"
    http_route {
      http_route_action {
        backend_group_id = yandex_alb_backend_group.app.id
      }
    }
  }
}

resource "yandex_alb_load_balancer" "app" {
  name               = "${var.project_name}-alb"
  network_id         = yandex_vpc_network.main.id
  security_group_ids = [yandex_vpc_security_group.alb.id]

  allocation_policy {
    location {
      zone_id   = var.zone
      subnet_id = yandex_vpc_subnet.app.id
    }
  }

  listener {
    name = "http"
    endpoint {
      address {
        external_ipv4_address {}
      }
      ports = [80]
    }
    http {
      handler {
        http_router_id = yandex_alb_http_router.app.id
      }
    }
  }
}
