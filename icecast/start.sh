#!/bin/sh
# Writes the configuration to /tmp from the environment, then runs Icecast.
set -eu
: "${SOURCE_PASSWORD:?}"
case "$SOURCE_PASSWORD" in
  *[!A-Za-z0-9_.-]*) echo "STREAM_SOURCE_PASSWORD may only contain letters, digits, _ . and -" >&2; exit 1 ;;
esac
random() { head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n'; }

cat > /tmp/icecast.xml <<EOF
<icecast>
  <limits><clients>50</clients><sources>5</sources></limits>
  <authentication>
    <source-password>$SOURCE_PASSWORD</source-password>
    <relay-password>$(random)</relay-password>
    <admin-user>admin</admin-user>
    <admin-password>$(random)</admin-password>
  </authentication>
  <hostname>icecast</hostname>
  <listen-socket><port>8000</port></listen-socket>
  <!-- One mount per quality level (server/levels.ts). A new listener is sent this many bytes at once; the sizes matter, see there. -->
  <mount type="normal"><mount-name>/live.mp3</mount-name><burst-size>131072</burst-size></mount>
  <mount type="normal"><mount-name>/live-64.mp3</mount-name><burst-size>65536</burst-size></mount>
  <mount type="normal"><mount-name>/live-32.mp3</mount-name><burst-size>49152</burst-size></mount>
  <mount type="normal"><mount-name>/live-64.ogg</mount-name><burst-size>65536</burst-size></mount>
  <mount type="normal"><mount-name>/live-32.ogg</mount-name><burst-size>49152</burst-size></mount>
  <paths>
    <basedir>/usr/share/icecast</basedir>
    <logdir>/tmp</logdir>
    <webroot>/usr/share/icecast/web</webroot>
    <adminroot>/usr/share/icecast/admin</adminroot>
  </paths>
  <logging><errorlog>-</errorlog><accesslog>-</accesslog><loglevel>2</loglevel></logging>
</icecast>
EOF
exec icecast -c /tmp/icecast.xml
