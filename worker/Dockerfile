FROM mcr.microsoft.com/playwright:v1.50.0-noble

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY server.mjs ./

ENV PORT=7860
ENV NODE_ENV=production

EXPOSE 7860

CMD ["node", "server.mjs"]
