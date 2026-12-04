#!/bin/bash
set -e
# Older RPMs remove their alternative during postun, after the new postinstall.
# Restore the entry only after all outgoing scriptlets have finished.
if [ -x '/opt/Madeireira Sol Nascente DEV/madeireira-sol-nascente-dev' ]; then
  if type update-alternatives >/dev/null 2>&1; then
    update-alternatives --install '/usr/bin/madeireira-sol-nascente-dev' \
      'madeireira-sol-nascente-dev' '/opt/Madeireira Sol Nascente DEV/madeireira-sol-nascente-dev' 100
  else
    ln -sf '/opt/Madeireira Sol Nascente DEV/madeireira-sol-nascente-dev' '/usr/bin/madeireira-sol-nascente-dev'
  fi
fi
