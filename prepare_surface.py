"""Clip a licensed orthophoto or DTM into FlashTwin's display window."""
import argparse,json
from pathlib import Path
import numpy as np
from PIL import Image
import rasterio as rio
from rasterio.warp import reproject,Resampling
from rasterio.transform import from_bounds

def prepare(path,mode,source):
    center=json.loads(Path('backend/city.json').read_text())
    x,y=center['lon'],center['lat']
    n=4096 if mode=='aerial' else 257
    folder=Path('scene')
    folder.mkdir(exist_ok=True)
    trans=from_bounds(x-500/108500,y-500/111320,x+500/108500,y+500/111320,n,n)
    with rio.open(path) as src:
        if not src.crs:raise ValueError('Raster requires CRS')
        count=3 if mode=='aerial' else 1
        if src.count<count or (count==3 and src.dtypes[0]!='uint8'):raise ValueError('Use 8-bit RGB imagery or single-band heights in metres')
        out=np.empty((count,n,n),dtype='float32')
        for i in range(count):
            reproject(rio.band(src,i+1),out[i],dst_crs='EPSG:4326',dst_transform=trans,dst_nodata=np.nan,resampling=Resampling.bilinear)
        if not np.isfinite(out).all():raise ValueError('Incomplete coverage')
        if count==3:Image.fromarray(out.transpose(1,2,0).astype('uint8')).save(folder/'aerial.webp',quality=94)
        else:
            if out.min() < -500 or out.max()>9000:raise ValueError('Check elevation units')
            (folder/'surface.json').write_text(json.dumps(out[0].round(3).tolist()))
        (folder/(mode+'-source.txt')).write_text(source,encoding='utf8')
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('mode',choices=['surface','aerial'])
    p.add_argument('path')
    p.add_argument('source',help='Source, resolution, datum, date, licence and credit')
    a=p.parse_args()
    prepare(a.path,a.mode,a.source)
