# Deploy

BriefReady runs on a Google Cloud server that already runs another app. It is there for the demo and can be removed after it.

**Live since 2026-12-30:** https://brief-ready.34-131-203-109.sslip.io, from commit `a662ac8`.

```
browser -> Caddy (HTTPS, ports 80 and 443) -> BriefReady (127.0.0.1:3100, kept alive by PM2) -> Claude
```

What is on the server (checked 2026-12-30): Ubuntu 24.04, Node 24.24, PM2 7, 4.5 GB of free memory, Fail2ban watching SSH, password sign-in off. The other app uses port 4000 and runs in the PM2 of the user `agentlayer`. **We use the PM2 of the user `aaditya`, so the two never share a process list.**

- **Fail2ban:** already on. Nothing to do.
- **Firewall:** Google Cloud's own firewall already blocks our port and the other app's port from outside. Do not add `ufw`: it protects nothing more here and could lock you out.
- **Web server:** Caddy owns ports 80 and 443. Do not install Nginx. Caddy gets and renews HTTPS certificates by itself.

Run steps 1 to 6 as `aaditya`, in **one SSH session**, one block at a time. Stop when a result is not what the text says.

## 1. Values

The site needs a name, because browsers switch off the copy buttons and "Add a line" without HTTPS. The name below works at once and needs no DNS. For your own subdomain, first point its A record at the server's address, then use it here instead.

```bash
DOMAIN=brief-ready.34-131-203-109.sslip.io
PORT=3100
echo "name points to: $(getent ahostsv4 "$DOMAIN" | awk 'NR==1{print $1}')"
echo "this server is: $(curl -4 -s https://api.ipify.org)"
sudo ss -ltn | grep -q ":$PORT " && echo "PORT $PORT IS TAKEN" || echo "port $PORT is free"
command -v git || echo "GIT IS MISSING, run: sudo NEEDRESTART_MODE=l apt-get install -y git"
```

Both addresses must be the same.

## 2. Code

The server gets its own key, which can only read this repo.

```bash
ssh-keygen -q -t ed25519 -N "" -C brief-ready-server -f ~/.ssh/brief_ready
cat ~/.ssh/brief_ready.pub
```

On GitHub open the repo, then Settings, Deploy keys, Add deploy key. Paste the line and leave "Allow write access" off. Then:

```bash
git clone -c core.sshCommand="ssh -i ~/.ssh/brief_ready -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new" git@github.com:4ouro/brief-ready-hackathon.git ~/brief-ready
cd ~/brief-ready && git log -1 --oneline
```

## 3. Settings

Make a new Claude key for this server, with a low spend limit, so you can delete it after the demo. Everyone with `sudo` on the server can read it. This line asks for the key without showing it or saving it in the shell history:

```bash
read -rsp "Claude key: " K; echo; (umask 077; printf 'AI_MODE=on\nANTHROPIC_API_KEY=%s\n' "$K" > ~/brief-ready/.env); case $K in sk-ant-*) echo saved;; *) echo "THIS IS NOT A CLAUDE KEY";; esac; unset K
```

`MONGODB_URI` is optional. Without it everything works except saving a project with a link, which the page then hides. To add it, see "Switch on saving".

## 4. Build and start

`--include=dev` makes sure TypeScript is installed, which the build needs. `nice` lets the other app go first.

```bash
cd ~/brief-ready && npm ci --include=dev --no-audit --no-fund && nice -n 10 npm run build && echo "BUILD OK"
```

Only after `BUILD OK`:

```bash
pm2 start node_modules/next/dist/bin/next --name brief-ready --cwd ~/brief-ready --kill-timeout 55000 --restart-delay 3000 -- start -H 127.0.0.1 -p "$PORT"
curl -sI --retry 15 --retry-delay 2 --retry-connrefused "http://127.0.0.1:$PORT" | head -1; pm2 ls
curl -s -m 58 -H 'content-type: application/json' -d '{"message":"I run a small bakery and need a website with 5 pages. No blog please."}' "http://127.0.0.1:$PORT/api/review"; echo
```

You want `HTTP/1.1 200 OK`, then an answer with `"check":"agreed"` in it. If not, read `pm2 logs brief-ready --lines 50 --nostream`.

Make it come back after a reboot. The third line stops your own PM2 and starts it again the way a reboot does. It does not touch the other app.

```bash
pm2 save
sudo env PATH="$PATH" pm2 startup systemd -u aaditya --hp /home/aaditya
pm2 kill; sudo systemctl start pm2-aaditya; systemctl is-active pm2-aaditya; pm2 ls
```

You want `active`, and `brief-ready` with the status `online`.

- **One process only.** The review limits are counted in memory, so cluster mode would multiply them.
- **`--kill-timeout 55000`** lets a running review finish. PM2 normally kills an app after 1.6 seconds, and a review can take 50.
- **`-H 127.0.0.1`** keeps the port private. Otherwise people could skip Caddy and fake their address to avoid the limits.

## 5. Caddy and HTTPS

The other app depends on Caddy, so first check that its settings file is what Caddy really runs. This changes nothing and shows none of the contents:

```bash
systemctl show caddy -p ExecStart | grep -o -- '--config [^ ]*'; caddy version
norm() { python3 -c 'import json,sys; print(json.dumps(json.load(sys.stdin),sort_keys=True))'; }
RUNNING=$(curl -s http://127.0.0.1:2019/config/ | norm 2>/dev/null); FILE=$(sudo caddy adapt --config /etc/caddy/Caddyfile 2>/dev/null | norm 2>/dev/null)
[ ${#RUNNING} -gt 20 ] && [ "$RUNNING" = "$FILE" ] && echo "SAME, go on" || echo "DIFFERENT, STOP"
```

Go on only with `--config /etc/caddy/Caddyfile` and `SAME`. Anything else means a reload could change the other app.

This makes a backup, adds our site at the end, and checks the whole file. If the check fails, it puts the old file back.

```bash
sudo cp -p /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-brief-ready
sudo tee -a /etc/caddy/Caddyfile >/dev/null <<EOF

# brief-ready start
$DOMAIN {
    request_body {
        max_size 300KB
    }
    reverse_proxy 127.0.0.1:$PORT
}
# brief-ready end
EOF
sudo -u caddy -H caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1 | tail -2
sudo -u caddy -H caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 && echo "CADDY OK" || { sudo cp -p /etc/caddy/Caddyfile.before-brief-ready /etc/caddy/Caddyfile; echo "FAILED, OLD FILE IS BACK"; }
```

Only after `CADDY OK`. A reload does not interrupt the other app, and Caddy keeps the old settings if it dislikes the new ones.

```bash
sudo systemctl reload caddy && sleep 15 && curl -sI "https://$DOMAIN" | grep -iE '^(HTTP|content-security-policy|strict-transport)' | cut -c1-90
```

You want a 200 with both security lines. The first certificate can take a minute, so try the `curl` again before looking for a problem in `sudo journalctl -u caddy -n 50 --no-pager`.

## 6. Final check

In a browser on your own computer, then on a phone:

1. Open the site, use the example and review it. Try "Add a line" and a copy button.
2. Open the other app. It must work as before.

## Change to your own domain

Point the domain's A record at the server's address and wait until it answers. Drafts are saved in the browser for each address, so do this before sharing the link.

```bash
NEW=brief.example.com
sudo cp -p /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-domain
sudo sed -i "s/^brief-ready\.34-131-203-109\.sslip\.io {/$NEW {/" /etc/caddy/Caddyfile
sudo -u caddy -H caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 && sudo systemctl reload caddy && sleep 15 && curl -sI "https://$NEW" | head -1
```

## Switch on saving

Saving was still off on the live site on 2026-12-30.

1. In MongoDB, make a new user for this server only, with the role `readWrite` on the database `briefready` and nothing else. Use only letters and digits in the password, because other characters can break the address.
2. If the database limits who can connect, allow `34.131.203.109`.
3. On the server, add the address. This line asks for it without showing it or saving it in the shell history:

```bash
read -rsp "MongoDB address: " U; echo; case $U in mongodb://*|mongodb+srv://*) sed -i '/^MONGODB_URI=/d' ~/brief-ready/.env && printf 'MONGODB_URI=%s\n' "$U" >> ~/brief-ready/.env && echo saved;; *) echo "THIS IS NOT A MONGODB ADDRESS";; esac; unset U
```

Only after `saved`. The site is away for a moment, or until running reviews finish:

```bash
pm2 restart brief-ready
curl -s --retry 15 --retry-delay 2 --retry-connrefused http://127.0.0.1:3100 | grep -o "We store it only if you choose to save it" | head -1
```

You want that sentence back. It only shows that the setting is there, not that the database answers. So save a project on the site, open its link on another device, and delete it. Later deploys keep the setting.

## Release an update

Push to `main`. GitHub runs all checks, then puts the commit live (`.github/workflows/ci.yml`). Changes to `doc/` or the README alone do nothing. The server builds in a second folder, so the site is only away for a moment, or until running reviews finish. If the new version does not start, the old one comes back by itself.

- **Pause deploys**, for example while people test the site: in the repo open Settings, Secrets and variables, Actions, Variables, and set `DEPLOY` to `off`. The checks still run.
- **Go back:** in the Actions tab open the last good run and choose "Re-run all jobs". Commits before 2026-12-30 have no deploy script. For those, use the steps by hand.
- **By hand,** on the server: `bash ~/brief-ready/.github/deploy.sh FULL_COMMIT_ID`

Each deploy sets the review counts back to zero.

### Set up once

On your PC, make a key that is only for this, and give GitHub the private half:

```powershell
ssh-keygen -q -t ed25519 -N '""' -C github-deploy -f "$HOME\.ssh\brief_ready_deploy"
$env:GH_TOKEN = gh auth token -u Aaditya-4
cmd /c "gh secret set DEPLOY_KEY -R 4ouro/brief-ready-hackathon < %USERPROFILE%\.ssh\brief_ready_deploy"
Get-Content "$HOME\.ssh\brief_ready_deploy.pub"
```

On the server, allow that key to run the deploy script and nothing else. Paste the public line when asked:

```bash
cd ~/brief-ready && git pull --ff-only
read -rp "Public key: " P; case $P in ssh-ed25519\ *) echo "command=\"bash ~/brief-ready/.github/deploy.sh\",restrict $P" >> ~/.ssh/authorized_keys; echo added;; *) echo "NOT A PUBLIC KEY";; esac
```

Then switch it on, on your PC:

```powershell
gh variable set DEPLOY -b on -R 4ouro/brief-ready-hackathon
gh workflow run ci.yml -R 4ouro/brief-ready-hackathon
```

**Who can push to `main` can run code on this server,** because a build runs the code in the repo.

## When something is wrong

| Look at | Command |
| --- | --- |
| App logs. They never hold client messages | `pm2 logs brief-ready --lines 100 --nostream` |
| Caddy, such as 502 when the app is down, or certificate problems | `sudo journalctl -u caddy -n 50 --no-pager` |

If the app keeps restarting, a setting in `.env` is wrong. The log names it.

## Remove it after the demo

This removes only our lines from the Caddy file, so later changes for the other app stay.

```bash
sudo sed -i '/^# brief-ready start$/,/^# brief-ready end$/d' /etc/caddy/Caddyfile
sudo -u caddy -H caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 && sudo systemctl reload caddy && echo "CADDY OK"
pm2 delete brief-ready; pm2 save --force
sed -i '/brief-ready\/.github\/deploy.sh/d' ~/.ssh/authorized_keys
sudo env PATH="$PATH" pm2 unstartup systemd -u aaditya --hp /home/aaditya
rm -rf ~/brief-ready ~/brief-ready-new ~/brief-ready-old ~/.brief-ready-deploy.lock ~/.ssh/brief_ready ~/.ssh/brief_ready.pub ~/brief-ready-precheck.txt
```

Then delete the deploy key on GitHub, the Claude key in the Claude Console, the MongoDB user and the `briefready` database if you switched on saving, and the DNS record if you made one.
