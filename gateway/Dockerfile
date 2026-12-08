FROM ghcr.io/ylianst/meshcentral:1.3.2@sha256:a2eb6d93a415dac0d1e69f1d6f20dd4ace46b99de75d584559ed9cf223d51113

COPY browser/ /opt/remote-me-browser/
RUN node /opt/remote-me-browser/prepare-ui.mjs /opt/meshcentral/meshcentral

COPY gateway/manage.mjs /opt/meshcentral/remote-me/manage.mjs
ENTRYPOINT ["node", "/opt/meshcentral/remote-me/manage.mjs"]
CMD ["serve"]
