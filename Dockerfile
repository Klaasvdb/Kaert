FROM python:3.13-slim
COPY server/kaert.py /app/kaert.py
COPY web /app/static
WORKDIR /app
# Draai niet als root. Zorg dat de gegevensmap schrijfbaar is voor deze gebruiker (of gebruik --user).
USER 1000:1000
EXPOSE 8000
VOLUME /data
HEALTHCHECK --interval=60s --timeout=5s CMD python -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8000/gezond')"
CMD ["python", "-u", "/app/kaert.py"]
