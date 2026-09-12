import * as T from 'three';
import rooms from '../content/district-01/interiors.json';
import { SpriteBatch } from '../render/SpriteBatch.ts';
export function interiorView(id: string, atlas: T.Texture): T.Group {
    const data = rooms.find(r => r.id === id)!;
    const group = new T.Group();
    const floor = new T.Mesh(new T.BoxGeometry(data.width, .2, data.depth), new T.MeshStandardMaterial({ color: data.color, roughness: .4 }));
    floor.position.y = -.12;
    group.add(floor);
    const material = new T.MeshStandardMaterial({ color: 0x263d48, flatShading: true });
    const back = new T.Mesh(new T.BoxGeometry(12, 4, .3), material);
    back.position.set(0, 2, -5);
    group.add(back);
    const side = new T.Mesh(new T.BoxGeometry(.3, 4, 10), material);
    side.position.set(-6, 2, 0);
    group.add(side);
    const props = new SpriteBatch(data.props.length, atlas, true);
    data.props.forEach((p, i) => props.set(i, p[0]!, 0, p[1]!, 2, 2, 8 + p[2]!));
    group.add(props.mesh);
    const person = new SpriteBatch(1, atlas);
    person.set(0, 0, 0, -1, 1.3, 2, 9, 1);
    group.add(person.mesh);
    const exit = new T.Mesh(new T.PlaneGeometry(2, .7), new T.MeshBasicMaterial({ color: 0x65d9c5 }));
    exit.rotation.x = -Math.PI / 2;
    exit.position.set(0, .01, 4.2);
    group.add(exit);
    return group;
}
