// A skeleton that can be posed in code: bones turned away from how the model was built, by angles
// given in the animal's own space (X right, Y up, -Z forward). What level 2's animals are posed with.

import * as THREE from 'three';
import type { SkinnedModel } from '../world/assets';

interface Joint {
  bone: THREE.Bone;
  restLocal: THREE.Quaternion;
  restWorld: THREE.Quaternion;
  restWorldInv: THREE.Quaternion;
  /** Where the joint is in the model as built. */
  at: THREE.Vector3;
}

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

export class Poser {
  readonly root: THREE.Object3D;
  private joints = new Map<string, Joint>();
  private q = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();

  constructor(protected model: SkinnedModel) {
    this.root = model.root;
    this.root.updateMatrixWorld(true);
    const inv = this.root.matrixWorld.clone().invert();
    const rootInv = new THREE.Quaternion();
    this.root.getWorldQuaternion(rootInv).invert();
    for (const [name, bone] of model.bones) {
      const restWorld = bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(rootInv);
      const at = bone.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
      this.joints.set(name, { bone, restLocal: bone.quaternion.clone(), restWorld, restWorldInv: restWorld.clone().invert(), at });
    }
  }

  protected joint(name: string): Joint {
    const j = this.joints.get(name);
    if (!j) throw new Error(`No bone named ${name}`);
    return j;
  }

  /** Turn a joint away from rest, riding along with whatever its parents do. Radians. */
  protected turn(name: string, pitch = 0, yaw = 0, roll = 0) {
    const j = this.joint(name);
    const q = this.q.identity();
    if (yaw) q.multiply(this.q2.setFromAxisAngle(Y, yaw));
    if (pitch) q.multiply(this.q2.setFromAxisAngle(X, pitch));
    if (roll) q.multiply(this.q2.setFromAxisAngle(Z, roll));
    j.bone.quaternion.copy(j.restLocal).multiply(j.restWorldInv).multiply(q).multiply(j.restWorld);
  }

  /** Where a joint is now, in the animal's space, once its parents have been posed. */
  protected where(name: string, out: THREE.Vector3): THREE.Vector3 {
    const bone = this.joint(name).bone;
    out.copy(bone.position);
    for (let p: THREE.Object3D | null = bone.parent; p && p !== this.root; p = p.parent) {
      p.updateMatrix();
      out.applyMatrix4(p.matrix);
    }
    return out;
  }
}
