import { useEffect, useState, type FC } from 'react';
import { dashboard } from '@wix/dashboard';
import { CustomModalLayout, Text } from '@wix/design-system';
import { BusinessManagerTheme } from '../../BusinessManagerTheme';
import config from './vocal-stack-confirm.config.ts';

type Params = { title?: string; message?: string; confirm?: string; destructive?: boolean };

const Modal: FC = () => {
  const [p, setP] = useState<Params>({});
  useEffect(() => {
    const { disconnect } = dashboard.observeState<Params>((params) => setP(params ?? {}));
    return disconnect;
  }, []);
  return (
    <BusinessManagerTheme>
      <CustomModalLayout
        width={config.width}
        title={p.title || config.title}
        showHeaderDivider={false}
        showFooterDivider={false}
        closeButtonProps={{ size: 'small' }}
        primaryButtonText={p.confirm || 'Confirm'}
        primaryButtonProps={{ skin: p.destructive ? 'destructive' : 'standard' }}
        secondaryButtonText="Cancel"
        secondaryButtonProps={{ skin: 'dark' }}
        primaryButtonOnClick={() => dashboard.closeModal({ confirmed: true })}
        secondaryButtonOnClick={() => dashboard.closeModal({ confirmed: false })}
        onCloseButtonClick={() => dashboard.closeModal({ confirmed: false })}
        content={<Text>{p.message ?? ''}</Text>}
      />
    </BusinessManagerTheme>
  );
};

export default Modal;
