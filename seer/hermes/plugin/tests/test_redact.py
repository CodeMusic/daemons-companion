"""C-745: the BlueBubbles webhook's password never reaches Hermes's logs (aiohttp.access prints the whole URL)."""
import io
import logging

from daemons_levels import redact


def logged(msg, *args):
    log, out = logging.getLogger(redact.LOGGER), io.StringIO()
    h = logging.StreamHandler(out)
    log.addHandler(h)
    level, log.level = log.level, logging.INFO
    try:
        log.info(msg, *args)
    finally:
        log.removeHandler(h)
        log.level = level
    return out.getvalue()


def test_the_password_is_taken_out_and_the_rest_kept():
    redact.install()
    out = logged('%s "%s" %s', "127.0.0.1", "POST /bluebubbles-webhook?password=s3%20cret&x=1 HTTP/1.1", 200)
    assert "s3" not in out and "cret" not in out
    assert "/bluebubbles-webhook?password=***&x=1 HTTP/1.1" in out and "200" in out


def test_guid_key_and_token_parameters_too():
    redact.install()
    for k in ("guid", "token", "PASSWORD"):
        assert "hush" not in logged(f"POST /w?a=1&{k}=hush HTTP/1.1")


def test_a_line_without_one_is_unchanged_and_install_is_once():
    redact.install()
    redact.install()
    assert logged("GET /health %d", 200) == "GET /health 200\n"
    assert sum(isinstance(f, redact.Redact) for f in logging.getLogger(redact.LOGGER).filters) == 1


def test_a_malformed_record_is_never_fatal():
    redact.install()
    f = next(f for f in logging.getLogger(redact.LOGGER).filters if isinstance(f, redact.Redact))
    bad = logging.LogRecord(redact.LOGGER, logging.INFO, "", 0, "password=%d", ("x",), None)
    assert f.filter(bad) is False          # a line that cannot be read cannot be shown clean: dropped
