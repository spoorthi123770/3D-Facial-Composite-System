FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOME=/root \
    BLENDER_PATH=/opt/blender/blender \
    BLENDER_RESOLUTION=384 \
    BLENDER_SAMPLES=12 \
    BLENDER_SUBSURF=0 \
    BLENDER_ASSET_SUBDIV=0 \
    BLENDER_DENOISE=0 \
    BLENDER_THREADS=1 \
    BLENDER_TEXTURE_LIMIT=256 \
    BLENDER_RENDER_TIMEOUT=180

# 1. Runtime libraries required by headless Blender 4.2 Linux x64 + download/extract tools
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    unzip \
    xz-utils \
    libgl1 \
    libglu1-mesa \
    libxi6 \
    libxrender1 \
    libxxf86vm1 \
    libxfixes3 \
    libxkbcommon0 \
    libsm6 \
    libice6 \
    libgomp1 \
    libdbus-1-3 \
    && rm -rf /var/lib/apt/lists/*

# 2. Install Blender 4.2.5 LTS (official Linux x64 release)
ARG BLENDER_VERSION=4.2.5
RUN curl -fsSL "https://download.blender.org/release/Blender4.2/blender-${BLENDER_VERSION}-linux-x64.tar.xz" -o /tmp/blender.tar.xz \
    && mkdir -p /opt/blender \
    && tar -xf /tmp/blender.tar.xz -C /opt/blender --strip-components=1 \
    && rm -f /tmp/blender.tar.xz \
    && /opt/blender/blender --version

# 3. Install MPFB 2.0.18 from official Blender Extensions platform + MakeHuman CC0 assets
RUN /opt/blender/blender --background --command extension repo-add blender_org --clear-all \
      --url "https://extensions.blender.org/api/v1/extensions/" \
    && /opt/blender/blender --background --online-mode --command extension install -s -e mpfb \
    && curl -fsSL "https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip" -o /tmp/mh_assets.zip \
    && mkdir -p /root/.config/blender/4.2/extensions/.user/blender_org/mpfb/data \
    && unzip -q /tmp/mh_assets.zip "eyes/*" "eyebrows/*" "eyelashes/*" "hair/*" \
       -d /root/.config/blender/4.2/extensions/.user/blender_org/mpfb/data \
    && rm -f /tmp/mh_assets.zip

# 4. Build-time verification: Blender 4.2.5, MPFB 2.0.18, and required MakeHuman assets
RUN /opt/blender/blender --background --python-expr "\
import sys; \
from bl_ext.blender_org.mpfb.services.assetservice import AssetService; \
eyes = AssetService.get_asset_list('eyes'); \
brows = AssetService.get_asset_list('eyebrows'); \
lashes = AssetService.get_asset_list('eyelashes'); \
hair = AssetService.get_asset_list('hair'); \
print('MPFB ASSETS:', len(eyes), len(brows), len(lashes), len(hair)); \
assert 'High-poly' in eyes, 'Missing High-poly eyes'; \
assert 'Eyebrow001' in brows and 'Eyebrow006' in brows and 'Eyebrow009' in brows, 'Missing eyebrows'; \
assert 'Eyelashes01' in lashes and 'Eyelashes02' in lashes, 'Missing eyelashes'; \
assert all(k in hair for k in ('Short01','Bob01','Bob02','Long01','Afro01','Ponytail01')), 'Missing hair'; \
print('BUILD VERIFICATION PASSED')"

# 5. Install FastAPI backend dependencies
WORKDIR /app
COPY backend/requirements.txt /app/backend/requirements.txt
RUN pip install --no-cache-dir -r /app/backend/requirements.txt

# 6. Copy backend and Blender render script
COPY backend /app/backend
COPY blender_poc/render_poc.py /app/blender_poc/render_poc.py
RUN mkdir -p /app/blender_poc/renders/generated

WORKDIR /app/backend
EXPOSE 8000
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
