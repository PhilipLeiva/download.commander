# Icecast for the live stream. Only the app container talks to it; its port is never published.
FROM alpine:3.22
RUN apk add --no-cache icecast
COPY start.sh /start.sh
USER icecast
CMD ["sh", "/start.sh"]
