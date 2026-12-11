# The church's live-stream relay: checks OBS's stream key and sends the stream on to every
# destination switched on in the app, puts it on R2 and makes the in-building feed
# (docs/LIVE_STREAMING.md).
FROM node:22-alpine
RUN apk add --no-cache ffmpeg
WORKDIR /app
COPY relay.mjs s3.mjs ./
USER node
CMD ["node", "relay.mjs"]
