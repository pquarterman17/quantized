# ruff: noqa: E501, E701, E702, F841, I001  (an independent generator, kept as it was written)
"""A second, independent map generator: its own Parratt, a bright beam about one channel wide on a
multilayer or a two-layer film, a horizon cut and a sloped background. It broke the first version
of the dead and hot channel test, which took the ridge for hot pixels."""

import numpy as np
from pathlib import Path

L=1.540598
def parratt(q,layers):  # layers: (d,sld A^-2 complex,rough of top interface); first=air last=sub
    k0=q/2+0j; ks=[np.sqrt(k0**2-4*np.pi*(s)) for _,s,_ in layers]
    r=np.zeros_like(k0)
    for i in range(len(layers)-2,-1,-1):
        f=(ks[i]-ks[i+1])/(ks[i]+ks[i+1])*np.exp(-2*ks[i]*ks[i+1]*layers[i+1][2]**2)
        p=np.exp(2j*ks[i+1]*layers[i+1][0]) if i+1<len(layers)-1 else 0
        r=(f+r*p)/(1+f*r*p)
    return abs(r)**2
films={"Au15Ni": [(0,0,0),(152.,1.246e-4-1.1e-5j,5.),(301.,6.4e-5-1.3e-6j,4.),(0,2.01e-5-4.6e-7j,3.)],
       "ML10":   [(0,0,0)]+[x for _ in range(10) for x in ((28.,1.0e-4-9e-6j,4.),(35.,4.2e-5-2e-6j,4.))]+[(0,2.01e-5-4.6e-7j,3.)]}
def make(film,off,seed,path,I0=4e7,sig=0.012,bkg=30.,t=2.0,dead=None):
    rng=np.random.default_rng(seed); om=np.arange(0.15,3.0,0.01); ch=np.arange(-127,128)*0.0131
    de=np.linspace(-4,4,81)*sig; w=np.exp(-de**2/2/sig**2); w/=w.sum(); s=[]
    for o in om:
        th=o+off; R=parratt(4*np.pi/L*np.sin(np.radians(np.maximum(th+de,1e-4))),films[film])*(th+de>0)
        tt=2*o+ch; lam=np.zeros(ch.size)
        c2=2*th+de    # ray at +de leaves at 2 theta + de
        idx=np.round((c2-tt[0])/0.0131).astype(int); ok=(idx>=0)&(idx<255); np.add.at(lam,idx[ok],(I0*w*R)[ok])
        ex=tt-o; q=4*np.pi/L*np.sin(np.radians(tt/2)); Rm=(I0*w*R).sum()
        lam+=2e-4*Rm/(1+((ch-2*off)/0.25)**2)+bkg*0.05*(1+0.3*ch)      # diffuse wing + sloped background
        lam=np.where(ex<0,0,lam); n=rng.poisson(np.maximum(lam,0)*t)
        if dead is not None: n[dead]=0
        s.append(f'<scan appendNumber="{len(s)}" mode="Continuous" scanAxis="2Theta" status="Completed"><dataPoints><positions axis="2Theta" unit="deg"><startPosition>{tt[0]:.6f}</startPosition><endPosition>{tt[-1]:.6f}</endPosition></positions><positions axis="Omega" unit="deg"><commonPosition>{o:.5f}</commonPosition></positions><commonCountingTime unit="seconds">{t}</commonCountingTime><counts unit="counts">{" ".join(map(str,n))}</counts></dataPoints></scan>')
    Path(path).write_text('<?xml version="1.0"?><xrdMeasurements xmlns="http://www.xrdml.com/XRDMeasurement/2.1" status="Completed"><xrdMeasurement measurementType="Area measurement" status="Completed"><usedWavelength intended="K-Alpha 1"><kAlpha1 unit="Angstrom">1.540598</kAlpha1><kAlpha2 unit="Angstrom">1.544426</kAlpha2><kBeta unit="Angstrom">1.39225</kBeta><ratioKAlpha2KAlpha1>0</ratioKAlpha2KAlpha1></usedWavelength>'+"".join(s)+"</xrdMeasurement></xrdMeasurements>")
    return om,de,w
