// A Playwright Route terminal operation must be attempted exactly once.
// Once context teardown starts, Playwright can have settled or closed a pending request.
// Never issue a fallback abort after a failed fulfill/continue; fail the report on other errors.
async function settleRoute(route,method,args,closing,recordFailure) {
  try {
    await route[method](...args);
    return true;
  } catch(error) {
    const message=String(error?.message||'');
    if (!(closing() && /Route is already handled!|Target page, context or browser has been closed|Target closed/i.test(message))) recordFailure();
    return false;
  }
}
module.exports={settleRoute};
