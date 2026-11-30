// C-628: another program run from this one (sys.h).
#include "sys.h"

#include <algorithm>
#include <cctype>
#include <cerrno>
#include <chrono>
#include <csignal>
#include <cstdlib>
#include <fcntl.h>
#include <poll.h>
#include <sys/wait.h>
#include <unistd.h>

namespace sys {
namespace {
// where the program is: found here, in the parent, so the child between fork and exec does nothing but exec
std::string which(const std::string &program) {
  if (program.find('/') != std::string::npos) return access(program.c_str(), X_OK) == 0 ? program : "";
  const char *env = getenv("PATH");
  const std::string path = env && *env ? env : "/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin";
  for (size_t at = 0; at <= path.size();) {
    size_t colon = path.find(':', at);
    if (colon == std::string::npos) colon = path.size();
    const std::string full = (colon > at ? path.substr(at, colon - at) : std::string(".")) + "/" + program;
    if (access(full.c_str(), X_OK) == 0) return full;
    at = colon + 1;
  }
  return "";
}
}  // namespace

bool has(const std::string &program) { return !which(program).empty(); }

std::string firstLine(const std::string &out) {
  for (size_t at = 0; at < out.size();) {
    size_t end = out.find('\n', at);
    if (end == std::string::npos) end = out.size();
    size_t a = at, b = end;
    while (a < b && isspace((unsigned char)out[a])) a++;
    while (b > a && isspace((unsigned char)out[b - 1])) b--;
    if (b > a) return out.substr(a, b - a);
    at = end + 1;
  }
  return "";
}

Ran run(const std::vector<std::string> &argv, int seconds) {
  Ran r;
  if (argv.empty()) return r;
  const std::string program = which(argv[0]);
  if (program.empty()) { r.code = 127; return r; }
  std::vector<char *> av;
  for (auto &a : argv) av.push_back(const_cast<char *>(a.c_str()));
  av.push_back(nullptr);
  int fd[2];
  if (pipe(fd) != 0) return r;
  const int null = open("/dev/null", O_RDONLY);
  const pid_t pid = fork();
  if (pid < 0) { close(fd[0]); close(fd[1]); if (null >= 0) close(null); return r; }
  if (pid == 0) {
    setpgid(0, 0);   // a group of its own, so stopping it stops what it started
    if (null >= 0) dup2(null, 0);
    dup2(fd[1], 1);
    dup2(fd[1], 2);
    close(fd[0]);
    close(fd[1]);
    execv(program.c_str(), av.data());
    _exit(127);
  }
  close(fd[1]);
  if (null >= 0) close(null);
  const auto until = std::chrono::steady_clock::now() + std::chrono::seconds(seconds);
  char buf[1024];
  for (;;) {
    const long long left = std::chrono::duration_cast<std::chrono::milliseconds>(until - std::chrono::steady_clock::now()).count();
    if (left <= 0) { r.timedOut = true; break; }
    pollfd p{ fd[0], POLLIN, 0 };
    const int n = poll(&p, 1, (int)std::min<long long>(left, 500));
    if (n < 0 && errno != EINTR) break;
    if (n > 0) {
      const ssize_t got = read(fd[0], buf, sizeof buf);
      if (got <= 0) break;   // it closed its end: it is done
      if (r.out.size() < 65536) r.out.append(buf, (size_t)got);
    }
  }
  close(fd[0]);
  if (r.timedOut) { kill(-pid, SIGKILL); kill(pid, SIGKILL); }
  int status = 0;
  while (waitpid(pid, &status, 0) < 0 && errno == EINTR) {}
  r.code = r.timedOut ? -1 : WIFEXITED(status) ? WEXITSTATUS(status) : -1;
  return r;
}
}  // namespace sys
