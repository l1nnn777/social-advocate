resource "yandex_iam_service_account" "app_invoker" {
  name = "${var.project_name}-invoker"
}

resource "yandex_function_iam_binding" "app_invoker" {
  function_id = yandex_function.request_event.id
  role        = "functions.functionInvoker"
  members     = ["serviceAccount:${yandex_iam_service_account.app_invoker.id}"]
}

resource "yandex_function" "request_event" {
  name              = "${var.project_name}-request-event"
  user_hash         = filesha256("${path.module}/../function/function.zip")
  runtime           = var.function_runtime
  entrypoint        = "index.handler"
  memory            = 128
  execution_timeout = 10

  content {
    zip_filename = "${path.module}/../function/function.zip"
  }
}
