from studio import *
folder=HOME/'Samples'/'冲印'
data=[]
for i,name in enumerate(state['last'][:2]):
 f=Path(name);k=ident(f);paths[k]=f;data.append(dict(frame=i+1,id=k,d=state[k]))
contacts(dict(layout=dict(paper=4,dpi=300,margin=5,landscape=False,perPage=6),batch=data),folder)
assert receipts
page=Image.open(next(iter(receipts)))
assert page.size==(2480,3508)
print(page.size,page.info['dpi'])
