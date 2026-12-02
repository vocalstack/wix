import React from 'react';
import ReactDOM from 'react-dom/client';
import r2wc from 'react-to-webcomponent';
import { setAuthorization } from '../shared/api';
import { offerToken, siteToken } from './token';

setAuthorization(siteToken);

type Listener = (fn: unknown) => void;

export function element<P extends object>(Component: React.ComponentType<P>, props: (keyof P & string)[]): CustomElementConstructor {
  const Base = r2wc(Component, React, ReactDOM, { props: Object.fromEntries(props.map((p) => [p, 'string'])) as any }) as unknown as { new (): HTMLElement };
  return class extends Base {
    constructor() {
      super();
      Object.defineProperty(this, 'accessTokenListener', {
        configurable: true,
        value: (fn: unknown) => {
          offerToken(fn);
          (Object.getPrototypeOf(this) as { accessTokenListener?: Listener }).accessTokenListener?.call(this, fn);
        },
      });
    }

    connectedCallback() {
      if (!this.style.display) this.style.display = 'block';
      if (!this.style.height) this.style.height = '100%';
      (Base.prototype as { connectedCallback?: () => void }).connectedCallback?.call(this);
    }
  };
}
