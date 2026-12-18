exports.handler = async (event) => {
  let input = event;
  if (typeof event?.body === 'string') {
    try { input = JSON.parse(event.body); }
    catch { return { statusCode: 400, body: 'Invalid JSON' }; }
  }
  if (input?.source !== 'legal-aid-app') return { statusCode: 400, body: 'Invalid event source' };
  console.log(JSON.stringify({
    event: 'request_received',
    source: 'legal-aid-app',
    received_at: new Date().toISOString()
  }));

  return {
    statusCode: 200,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ok: true, processed: true })
  };
};
