resource "yandex_vpc_network" "main" {
  name = "${var.project_name}-network"
}

resource "yandex_vpc_subnet" "app" {
  name           = "${var.project_name}-subnet"
  zone           = var.zone
  network_id     = yandex_vpc_network.main.id
  v4_cidr_blocks = ["10.10.0.0/24"]
}

resource "yandex_vpc_security_group" "alb" {
  name       = "${var.project_name}-alb-sg"
  network_id = yandex_vpc_network.main.id

  ingress {
    protocol       = "TCP"
    description    = "HTTP from trusted demo network only"
    port           = 80
    v4_cidr_blocks = [var.ssh_allowed_cidr]
  }

  ingress {
    protocol          = "TCP"
    description       = "Yandex Cloud load balancer health checks"
    port              = 30080
    predefined_target = "loadbalancer_healthchecks"
  }

  egress {
    protocol       = "ANY"
    description    = "Outbound traffic"
    v4_cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "yandex_vpc_security_group" "app" {
  name       = "${var.project_name}-app-sg"
  network_id = yandex_vpc_network.main.id

  ingress {
    protocol          = "TCP"
    description       = "Application traffic from ALB"
    port              = 3000
    security_group_id = yandex_vpc_security_group.alb.id
  }

  ingress {
    protocol       = "TCP"
    description    = "SSH from trusted network only"
    port           = 22
    v4_cidr_blocks = [var.ssh_allowed_cidr]
  }

  egress {
    protocol       = "ANY"
    description    = "Outbound traffic"
    v4_cidr_blocks = ["0.0.0.0/0"]
  }
}
