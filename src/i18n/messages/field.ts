import { defineMessages } from '../defineMessages';

export const fieldMessages = defineMessages<{
  displayName: Record<never, never>;
  username: Record<never, never>;
  email: Record<never, never>;
  password: Record<never, never>;
  masterPassword: Record<never, never>;
  fullName: Record<never, never>;
  phone: Record<never, never>;
  addressLine1: Record<never, never>;
  addressLine2: Record<never, never>;
  city: Record<never, never>;
  postalCode: Record<never, never>;
  country: Record<never, never>;
  cardholderName: Record<never, never>;
  brand: Record<never, never>;
  expiry: Record<never, never>;
  expiryMonth: Record<never, never>;
  expiryYear: Record<never, never>;
  cardNumber: Record<never, never>;
  securityCode: Record<never, never>;
  pin: Record<never, never>;
  title: Record<never, never>;
  body: Record<never, never>;
  tags: Record<never, never>;
  vault: Record<never, never>;
  name: Record<never, never>;
  color: Record<never, never>;
  displayNamePlaceholder: Record<never, never>;
  usernamePlaceholder: Record<never, never>;
  emailPlaceholder: Record<never, never>;
  fullNamePlaceholder: Record<never, never>;
  phonePlaceholder: Record<never, never>;
  addressLine1Placeholder: Record<never, never>;
  addressLine2Placeholder: Record<never, never>;
  cityPlaceholder: Record<never, never>;
  postalCodePlaceholder: Record<never, never>;
  countryPlaceholder: Record<never, never>;
  cardholderNamePlaceholder: Record<never, never>;
  brandPlaceholder: Record<never, never>;
  expiryMonthPlaceholder: Record<never, never>;
  expiryYearPlaceholder: Record<never, never>;
  titlePlaceholder: Record<never, never>;
  bodyPlaceholder: Record<never, never>;
  vaultNamePlaceholder: Record<never, never>;
  profileNamePlaceholder: Record<never, never>;
  tagNamePlaceholder: Record<never, never>;
}>({
  displayName: {
    id: 'field.displayName',
    defaultMessage: 'display name',
    description: 'Label for an item display name field'
  },
  username: {
    id: 'field.username',
    defaultMessage: 'username',
    description: 'Label for an account username field'
  },
  email: {
    id: 'field.email',
    defaultMessage: 'email',
    description: 'Label for an email address field on an account or identity'
  },
  password: {
    id: 'field.password',
    defaultMessage: 'password',
    description: 'Label for an account password field'
  },
  masterPassword: {
    id: 'field.masterPassword',
    defaultMessage: 'Master password',
    description: 'Label for the master password input that unlocks or deletes a profile or vault'
  },
  fullName: {
    id: 'field.fullName',
    defaultMessage: 'full name',
    description: 'Label for an identity full name field'
  },
  phone: {
    id: 'field.phone',
    defaultMessage: 'phone',
    description: 'Label for an identity phone number field'
  },
  addressLine1: {
    id: 'field.addressLine1',
    defaultMessage: 'address line 1',
    description: 'Label for the first street address line of an identity'
  },
  addressLine2: {
    id: 'field.addressLine2',
    defaultMessage: 'address line 2',
    description: 'Label for the second address line of an identity'
  },
  city: {
    id: 'field.city',
    defaultMessage: 'city',
    description: 'Label for an identity city field'
  },
  postalCode: {
    id: 'field.postalCode',
    defaultMessage: 'postal code',
    description: 'Label for an identity postal code field'
  },
  country: {
    id: 'field.country',
    defaultMessage: 'country',
    description: 'Label for an identity country field'
  },
  cardholderName: {
    id: 'field.cardholderName',
    defaultMessage: 'cardholder name',
    description: 'Label for the name printed on a payment card'
  },
  brand: {
    id: 'field.brand',
    defaultMessage: 'brand',
    description: 'Label for a payment card brand field'
  },
  expiry: {
    id: 'field.expiry',
    defaultMessage: 'expiry',
    description: 'Label for the combined card expiry month and year display'
  },
  expiryMonth: {
    id: 'field.expiryMonth',
    defaultMessage: 'expiry month',
    description: 'Label for a card expiry month input'
  },
  expiryYear: {
    id: 'field.expiryYear',
    defaultMessage: 'expiry year',
    description: 'Label for a card expiry year input'
  },
  cardNumber: {
    id: 'field.cardNumber',
    defaultMessage: 'card number',
    description: 'Label for a card number field'
  },
  securityCode: {
    id: 'field.securityCode',
    defaultMessage: 'security code',
    description: 'Label for a card security code field'
  },
  pin: {
    id: 'field.pin',
    defaultMessage: 'pin',
    description: 'Label for a card PIN field'
  },
  title: {
    id: 'field.title',
    defaultMessage: 'title',
    description: 'Label for a note title field'
  },
  body: {
    id: 'field.body',
    defaultMessage: 'body',
    description: 'Label for a note body field'
  },
  tags: {
    id: 'field.tags',
    defaultMessage: 'tags',
    description: 'Heading for the tags section on an item'
  },
  vault: {
    id: 'field.vault',
    defaultMessage: 'vault',
    description: 'Label for choosing the vault that contains an item'
  },
  name: {
    id: 'field.name',
    defaultMessage: 'name',
    description: 'Label for a vault name or profile name field'
  },
  color: {
    id: 'field.color',
    defaultMessage: 'color',
    description: 'Label for the colour picker'
  },
  displayNamePlaceholder: {
    id: 'field.displayNamePlaceholder',
    defaultMessage: 'Display Name',
    description: 'Placeholder for an item display name input'
  },
  usernamePlaceholder: {
    id: 'field.usernamePlaceholder',
    defaultMessage: 'Username',
    description: 'Placeholder for an account username input'
  },
  emailPlaceholder: {
    id: 'field.emailPlaceholder',
    defaultMessage: 'email@example.com',
    description: 'Placeholder example for an email address input'
  },
  fullNamePlaceholder: {
    id: 'field.fullNamePlaceholder',
    defaultMessage: 'Full Name',
    description: 'Placeholder for an identity full name input'
  },
  phonePlaceholder: {
    id: 'field.phonePlaceholder',
    defaultMessage: '+1 555 0000',
    description: 'Placeholder example for a phone number input'
  },
  addressLine1Placeholder: {
    id: 'field.addressLine1Placeholder',
    defaultMessage: 'Street Address',
    description: 'Placeholder for the first street address input'
  },
  addressLine2Placeholder: {
    id: 'field.addressLine2Placeholder',
    defaultMessage: 'Apartment, suite, unit…',
    description: 'Placeholder for the second address line input'
  },
  cityPlaceholder: {
    id: 'field.cityPlaceholder',
    defaultMessage: 'City',
    description: 'Placeholder for an identity city input'
  },
  postalCodePlaceholder: {
    id: 'field.postalCodePlaceholder',
    defaultMessage: 'Postal Code',
    description: 'Placeholder for an identity postal code input'
  },
  countryPlaceholder: {
    id: 'field.countryPlaceholder',
    defaultMessage: 'Country',
    description: 'Placeholder for an identity country input'
  },
  cardholderNamePlaceholder: {
    id: 'field.cardholderNamePlaceholder',
    defaultMessage: 'Name on card',
    description: 'Placeholder for the cardholder name input'
  },
  brandPlaceholder: {
    id: 'field.brandPlaceholder',
    defaultMessage: 'e.g. Visa',
    description: 'Placeholder example for a card brand input'
  },
  expiryMonthPlaceholder: {
    id: 'field.expiryMonthPlaceholder',
    defaultMessage: 'e.g. 07',
    description: 'Placeholder example for a card expiry month input'
  },
  expiryYearPlaceholder: {
    id: 'field.expiryYearPlaceholder',
    defaultMessage: 'e.g. 2030',
    description: 'Placeholder example for a card expiry year input'
  },
  titlePlaceholder: {
    id: 'field.titlePlaceholder',
    defaultMessage: 'Title',
    description: 'Placeholder for a note title input'
  },
  bodyPlaceholder: {
    id: 'field.bodyPlaceholder',
    defaultMessage: 'Start typing…',
    description: 'Placeholder for a note body text area'
  },
  vaultNamePlaceholder: {
    id: 'field.vaultNamePlaceholder',
    defaultMessage: 'Vault Name',
    description: 'Placeholder for a vault name input'
  },
  profileNamePlaceholder: {
    id: 'field.profileNamePlaceholder',
    defaultMessage: 'Your name',
    description: 'Placeholder for the profile name input in settings'
  },
  tagNamePlaceholder: {
    id: 'field.tagNamePlaceholder',
    defaultMessage: 'Tag name...',
    description: 'Placeholder in the inline tag name input'
  }
});
